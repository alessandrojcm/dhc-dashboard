defmodule Dhc.StripeSync do
  @moduledoc """
  Context module for Stripe membership sync.

  Provides database queries and Stripe API interaction for the
  `Dhc.StripeSync.Worker`. This separation keeps the worker focused on
  job orchestration while the context handles domain logic.

  ## Coverage and the Inactivity Reason

  A Member is active while every membership price has a covering
  subscription (see `@covering_statuses`). `past_due` covers: a failed
  payment keeps club access while Stripe retries, and makes the Member
  inactive only once the retries are exhausted. The club's Stripe setting
  then cancels the subscription (reason `payment_failed`) and marks its
  invoice uncollectible; subscriptions that were already `unpaid` before that
  setting changed are left as they are and still read as payment failed.

  When a Member loses coverage, the sync records why beside `is_active`
  (`Dhc.Membership.InactivityReason`: cancelled, payment failed or unknown),
  derived from every subscription Stripe lists for them. Webhooks re-sync
  the customer, so the reason follows Stripe without a separate route, and
  running the sync over every inactive Member's customer backfills it.
  """

  require Logger

  alias Dhc.Membership.InactivityReason
  alias Dhc.Stripe.LookupKeys
  alias Dhc.Stripe.Operations
  alias Dhc.StripeSync.Repository

  @price_cache_ttl_hours 24

  # Subscription statuses that satisfy an expected membership price during
  # sync. `trialing` covers prices whose billing starts in the future
  # (e.g. a reactivated member's annual fee deferred to next January).
  # `past_due` covers because a failed payment keeps access while Stripe
  # retries; the owner chose this so a Member is not locked out by one
  # failed SEPA debit. Exhausted retries end as `canceled` (reason
  # `payment_failed`) or, for older subscriptions, `unpaid`, and neither
  # covers. `Dhc.Membership`'s reactivation guard applies the same rule.
  @covering_statuses ["active", "trialing", "past_due"]

  @type sync_summary :: %{
          target_customers: non_neg_integer(),
          stripe_subscriptions_scanned: non_neg_integer(),
          processed: non_neg_integer(),
          updated: non_neg_integer(),
          failed: non_neg_integer(),
          inactive: non_neg_integer(),
          paused: non_neg_integer(),
          active: non_neg_integer(),
          unchanged: non_neg_integer()
        }

  @type sync_action :: :inactive | :paused | :active | :unchanged

  # ── Target resolution ──────────────────────────────────────────────

  @doc """
  Resolves customer IDs that need syncing.

  If `customer_ids` is provided, those are deduplicated and returned directly.
  Otherwise, queries for members with stale payment data — i.e. whose
  `last_payment_date` is older than 24 hours or null.
  """
  @spec get_target_customer_ids([String.t()] | nil) :: [String.t()]
  def get_target_customer_ids(nil), do: get_stale_customer_ids()
  def get_target_customer_ids([]), do: get_stale_customer_ids()

  def get_target_customer_ids(customer_ids) when is_list(customer_ids) do
    deduped =
      customer_ids
      |> Enum.map(&String.trim/1)
      |> Enum.filter(&(byte_size(&1) > 0))
      |> Enum.uniq()

    Logger.info("[stripe-sync] Using manually provided customer IDs",
      input_count: length(customer_ids),
      target_count: length(deduped)
    )

    deduped
  end

  defp get_stale_customer_ids do
    stale_before = DateTime.add(DateTime.utc_now(), -24, :hour)

    rows = Repository.get_stale_customer_ids(stale_before)

    Logger.info("[stripe-sync] Resolved stale customer IDs",
      target_count: length(rows),
      stale_before: stale_before |> DateTime.to_iso8601()
    )

    rows
  end

  # ── Price ID caching ────────────────────────────────────────────────

  @doc """
  Retrieves all Stripe membership price IDs, using a 24-hour cache
  from the `settings` table.

  Returns `{:ok, [price_id]}` on success, `{:error, reason}` on failure.
  """
  @spec get_membership_price_ids() :: {:ok, [String.t()]} | {:error, term()}
  def get_membership_price_ids do
    cached = Repository.fetch_cached_price_id()

    if fresh_cache?(cached) do
      price_ids = String.split(cached.value, ",", trim: true)
      {:ok, price_ids}
    else
      fetch_price_ids_from_stripe()
    end
  end

  defp fresh_cache?(nil), do: false

  defp fresh_cache?(%{updated_at: updated_at}) when not is_nil(updated_at) do
    diff_hours = DateTime.diff(DateTime.utc_now(), updated_at, :hour)
    diff_hours <= @price_cache_ttl_hours
  end

  defp fresh_cache?(_), do: false

  defp fetch_price_ids_from_stripe do
    lookup_keys = LookupKeys.all()

    case list_membership_prices() do
      {:ok, prices} when prices != [] ->
        price_ids = Enum.map(prices, & &1["id"])

        Logger.info("[stripe-sync] Fetched Stripe membership price IDs",
          price_ids: price_ids,
          lookup_keys: lookup_keys
        )

        :ok = Repository.upsert_price_id_cache(Enum.join(price_ids, ","))
        {:ok, price_ids}

      {:ok, []} ->
        Logger.error("[stripe-sync] No Stripe prices found for lookup keys",
          lookup_keys: lookup_keys
        )

        {:error, :price_not_found}

      {:error, reason} ->
        {:error, reason}
    end
  end

  # ── Stripe API calls ────────────────────────────────────────────────

  @doc """
  Fetches all membership subscriptions for each target customer
  from the Stripe API across all membership price IDs.

  Returns `{:ok, %{subscriptions: map(), scanned: non_neg_integer()}}`
  where `subscriptions` maps `customer_id` → list of subscriptions,
  or `{:error, reason}`.
  """
  @spec fetch_latest_subscriptions([String.t()], MapSet.t(String.t()), String.t() | nil) ::
          {:ok, %{subscriptions: %{String.t() => [map()]}, scanned: non_neg_integer()}}
          | {:error, term()}
  def fetch_latest_subscriptions(price_ids, target_customer_ids, customer_id \\ nil) do
    Logger.info("[stripe-sync] Fetching Stripe subscriptions for target customers",
      target_customers: MapSet.size(target_customer_ids),
      price_ids: price_ids
    )

    Enum.reduce_while(price_ids, {:ok, %{subscriptions: %{}, scanned: 0}}, fn
      price_id, {:ok, %{subscriptions: acc, scanned: scanned}} ->
        case paginate_subscriptions(
               price_id,
               target_customer_ids,
               acc,
               scanned,
               nil,
               customer_id
             ) do
          {:ok, result} -> {:cont, {:ok, result}}
          {:error, reason} -> {:halt, {:error, reason}}
        end
    end)
  end

  # A webhook names one customer; listing every membership subscription to keep
  # one customer's would cost the whole scan per event. Bulk runs (the nightly
  # sync, a backfill) scan.
  defp only_customer([customer_id]), do: customer_id
  defp only_customer(_customer_ids), do: nil

  defp paginate_subscriptions(
         price_id,
         target_customer_ids,
         acc,
         scanned,
         starting_after,
         customer_id
       ) do
    case list_subscriptions(price_id, starting_after, customer_id) do
      {:ok, %{"data" => data, "has_more" => has_more}} ->
        new_acc =
          Enum.reduce(data, acc, &collect_target_subscription(&1, &2, target_customer_ids))

        new_scanned = scanned + length(data)

        if has_more and data != [] do
          last_id = List.last(data)["id"]

          paginate_subscriptions(
            price_id,
            target_customer_ids,
            new_acc,
            new_scanned,
            last_id,
            customer_id
          )
        else
          Logger.info("[stripe-sync] Completed Stripe subscription scan for price #{price_id}",
            scanned: new_scanned,
            matched_customers: map_size(new_acc)
          )

          {:ok, %{subscriptions: new_acc, scanned: new_scanned}}
        end

      {:ok, response} ->
        {:error, {:invalid_subscription_list, response}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp collect_target_subscription(subscription, acc, target_customer_ids) do
    customer_id = extract_customer_id(subscription)

    if MapSet.member?(target_customer_ids, customer_id) do
      Map.update(acc, customer_id, [subscription], &[subscription | &1])
    else
      acc
    end
  end

  # `expand[]=data.latest_invoice` makes Stripe return each subscription's
  # latest invoice as an object instead of a bare ID, so
  # `resolve_last_payment_date/1` can read its `paid_at`. Without it every
  # active member's last payment date falls back to the subscription's
  # original `start_date`.
  @subscriptions_expand "data.latest_invoice"

  defp extract_customer_id(%{"customer" => customer}) when is_binary(customer), do: customer

  defp extract_customer_id(%{"customer" => %{"id" => id}}), do: id

  # fallthrough — unlikely but safe
  defp extract_customer_id(_sub), do: nil

  @doc """
  Lists one page (up to 100) of subscriptions on `price_id`, in every status,
  with each latest invoice expanded. `starting_after` is the pagination
  cursor (the last subscription id of the previous page) or `nil`; a
  `customer_id` narrows the list to that customer.

  Errors are `Dhc.Stripe.Client`'s: `{:stripe_api, status, body}`,
  `{:http_error, exception}` or `:stripe_key_not_configured`.
  """
  @spec list_subscriptions(String.t(), String.t() | nil, String.t() | nil) ::
          {:ok, map()} | {:error, term()}
  def list_subscriptions(price_id, starting_after \\ nil, customer_id \\ nil) do
    opts = [status: "all", price: price_id, limit: 100, expand: [@subscriptions_expand]]

    Operations.get_subscriptions(
      %{},
      opts |> put_cursor(starting_after) |> put_customer(customer_id)
    )
  end

  defp put_customer(opts, nil), do: opts
  defp put_customer(opts, customer_id), do: Keyword.put(opts, :customer, customer_id)

  defp put_cursor(opts, nil), do: opts
  defp put_cursor(opts, starting_after), do: Keyword.put(opts, :starting_after, starting_after)

  @doc """
  Lists the active Stripe prices for the membership lookup keys.
  """
  @spec list_membership_prices() :: {:ok, [map()]} | {:error, term()}
  def list_membership_prices do
    case Operations.get_prices(%{}, lookup_keys: LookupKeys.all(), active: true, limit: 10) do
      {:ok, %{"data" => data}} when is_list(data) -> {:ok, data}
      {:ok, response} -> {:error, {:invalid_price_list, response}}
      {:error, reason} -> {:error, reason}
    end
  end

  # ── Customer sync ───────────────────────────────────────────────────

  @doc """
  Syncs a single customer's membership status against their Stripe subscriptions.

  The customer must have at least one covering subscription for EACH expected
  membership price. A subscription covers its price when its status is
  `active`, `trialing` (a trialing subscription awaits a future start,
  e.g. an annual fee deferred to next January) or `past_due` (Stripe is
  still retrying a failed payment). If any price lacks coverage, the
  customer is marked inactive with the Inactivity Reason derived from all of
  their subscriptions.

  With complete price coverage, `pause_collection` on any covering
  subscription resolves the member to paused.

  Returns `{:ok, action}` where action is `:inactive`, `:paused`, `:active`,
  or `:unchanged`. Returns `{:error, reason}` if the database write fails.
  """
  @spec sync_customer(String.t(), [map()] | nil, [String.t()]) ::
          {:ok, sync_action()} | {:error, term()}
  def sync_customer(customer_id, nil, _price_ids) do
    Logger.info("[stripe-sync] No subscriptions found for customer — marking inactive",
      customer_id: customer_id,
      reason: :no_membership_subscription
    )

    mark_inactive(customer_id, :no_membership_subscription, nil, :unknown)
  end

  def sync_customer(customer_id, subscriptions, price_ids) when is_list(subscriptions) do
    covering_subs = Enum.filter(subscriptions, &(&1["status"] in @covering_statuses))

    covered_price_ids =
      covering_subs
      |> Enum.map(&subscription_price_id/1)
      |> Enum.reject(&is_nil/1)
      |> Enum.uniq()

    missing_price_ids = price_ids -- covered_price_ids

    # Only a covering subscription can pause the member: a cancelled one keeps
    # its last `pause_collection` forever (see `Dhc.Membership`).
    paused_sub = Enum.find(covering_subs, &(Map.get(&1, "pause_collection") != nil))

    cond do
      missing_price_ids != [] ->
        Logger.info(
          "[stripe-sync] Customer missing covering subscription for price(s) — marking inactive",
          customer_id: customer_id,
          missing_price_ids: missing_price_ids,
          covered_price_ids: covered_price_ids,
          expected_price_ids: price_ids
        )

        mark_inactive(
          customer_id,
          {:missing_active_subscriptions, missing_price_ids},
          List.first(subscriptions),
          InactivityReason.derive(subscriptions, missing_price_ids)
        )

      paused_sub != nil ->
        mark_paused(customer_id, paused_sub)

      true ->
        best_covered = List.first(covering_subs)
        mark_active(customer_id, best_covered)
    end
  end

  defp subscription_price_id(subscription) do
    subscription
    |> get_in(["items", "data", Access.at(0), "price", "id"])
  end

  defp mark_inactive(customer_id, reason, subscription, inactivity_reason) do
    try do
      {:ok, updated_count} = Repository.mark_customer_inactive(customer_id, inactivity_reason)

      Logger.info(
        "[stripe-sync] Marked customer inactive",
        customer_id
        |> inactive_log_metadata(reason, subscription, updated_count)
        |> Keyword.put(:inactivity_reason, inactivity_reason)
      )

      {:ok, :inactive}
    rescue
      e ->
        Logger.error("[stripe-sync] Failed to mark customer inactive",
          customer_id: customer_id,
          inactive_reason: format_inactive_reason(reason),
          error: inspect(e)
        )

        {:error, {:db_error, e}}
    end
  end

  defp inactive_log_metadata(customer_id, reason, subscription, updated_count) do
    %{
      customer_id: customer_id,
      stripe_customer_id: customer_id,
      inactive_reason: format_inactive_reason(reason),
      inactive_updated_count: updated_count,
      subscription_id: subscription && Map.get(subscription, "id"),
      subscription_status: subscription && Map.get(subscription, "status"),
      subscription_created_at: subscription_created_at(subscription)
    }
    |> Enum.reject(fn {_key, value} -> value in [nil, [], ""] end)
  end

  defp format_inactive_reason(:no_membership_subscription), do: "no_membership_subscription"
  defp format_inactive_reason({:subscription_status, status}), do: "subscription_status:#{status}"

  defp format_inactive_reason({:missing_active_subscriptions, price_ids}),
    do: "missing_active_subscriptions:#{Enum.join(price_ids, ",")}"

  defp subscription_created_at(nil), do: nil

  defp subscription_created_at(subscription) do
    subscription
    |> Map.get("created")
    |> parse_unix_timestamp()
    |> then(fn
      nil -> nil
      created_at -> DateTime.to_iso8601(created_at)
    end)
  end

  defp mark_paused(customer_id, subscription) do
    pause_collection = Map.get(subscription, "pause_collection", %{})
    resumes_at = Map.get(pause_collection, "resumes_at")
    resume_date = parse_unix_timestamp(resumes_at)

    try do
      case Repository.mark_customer_paused(customer_id, resume_date) do
        :ok ->
          Logger.debug("[stripe-sync] Marked customer as paused",
            customer_id: customer_id,
            resume_date: if(resume_date, do: DateTime.to_iso8601(resume_date), else: nil)
          )

          {:ok, :paused}

        {:error, reason} ->
          Logger.error("[stripe-sync] Failed to mark customer as paused",
            customer_id: customer_id,
            error: inspect(reason)
          )

          {:error, {:db_error, reason}}
      end
    rescue
      e ->
        Logger.error("[stripe-sync] Failed to mark customer as paused",
          customer_id: customer_id,
          error: inspect(e)
        )

        {:error, {:db_error, e}}
    end
  end

  defp mark_active(customer_id, subscription) do
    last_payment_date = resolve_last_payment_date(subscription)
    ended_at = parse_unix_timestamp(Map.get(subscription, "ended_at"))

    try do
      case Repository.mark_customer_active(customer_id, last_payment_date, ended_at) do
        :ok ->
          Logger.debug("[stripe-sync] Marked customer as active",
            customer_id: customer_id,
            last_payment_date:
              if(last_payment_date, do: DateTime.to_iso8601(last_payment_date), else: nil)
          )

          {:ok, :active}

        {:error, reason} ->
          Logger.error("[stripe-sync] Failed to mark customer as active",
            customer_id: customer_id,
            error: inspect(reason)
          )

          {:error, {:db_error, reason}}
      end
    rescue
      e ->
        Logger.error("[stripe-sync] Failed to mark customer as active",
          customer_id: customer_id,
          error: inspect(e)
        )

        {:error, {:db_error, e}}
    end
  end

  @doc """
  Resolves the last payment date from a Stripe subscription.

  Uses the latest invoice's `paid_at` timestamp, falling back to
  the subscription's `start_date` when unavailable.
  """
  @spec resolve_last_payment_date(map()) :: DateTime.t() | nil
  def resolve_last_payment_date(subscription) do
    latest_invoice = Map.get(subscription, "latest_invoice")
    paid_at = safe_get_in(latest_invoice, ["status_transitions", "paid_at"])
    start_date = Map.get(subscription, "start_date")

    cond do
      is_number(paid_at) -> DateTime.from_unix!(paid_at)
      is_number(start_date) -> DateTime.from_unix!(start_date)
      true -> nil
    end
  end

  # get_in/2 crashes on non-nestable values (strings, numbers).
  # This wrapper returns nil for anything that isn't a map or list.
  defp safe_get_in(value, path) when is_map(value) or is_list(value), do: get_in(value, path)
  defp safe_get_in(_value, _path), do: nil

  defp parse_unix_timestamp(nil), do: nil

  defp parse_unix_timestamp(timestamp) when is_number(timestamp) do
    DateTime.from_unix!(timestamp)
  end

  defp parse_unix_timestamp(_), do: nil

  # ── Full batch sync ─────────────────────────────────────────────────

  @doc """
  Runs the full Stripe sync batch process.

  1. Resolves target customer IDs (stale members or manual override)
  2. Fetches the membership price ID (with caching)
  3. Fetches latest subscriptions from Stripe
  4. Syncs each customer individually
  5. Returns a summary of outcomes
  """
  @spec run_sync([String.t()] | nil) :: {:ok, sync_summary() | :no_targets} | {:error, term()}
  def run_sync(customer_ids \\ nil) do
    Logger.info("[stripe-sync] Starting stripe sync batch",
      manual_customer_ids_provided: customer_ids != nil and customer_ids != [],
      manual_customer_count: if(customer_ids, do: length(customer_ids), else: 0)
    )

    with target_ids <- get_target_customer_ids(customer_ids),
         :ok <- verify_targets(target_ids),
         {:ok, price_ids} <- get_membership_price_ids(),
         target_set <- MapSet.new(target_ids),
         {:ok, %{subscriptions: subscriptions, scanned: scanned}} <-
           fetch_latest_subscriptions(price_ids, target_set, only_customer(customer_ids)) do
      summary = sync_all_customers(target_ids, subscriptions, scanned, price_ids)
      {:ok, summary}
    else
      {:ok, :no_targets} = nothing_to_sync ->
        nothing_to_sync

      {:error, reason} = error ->
        Logger.error("[stripe-sync] Batch sync failed: #{inspect(reason)}")

        # Reasons are plain terms, which `Sentry.capture_exception/2` raises on.
        Sentry.capture_message("[stripe-sync] Batch sync failed",
          level: :error,
          extra: %{reason: inspect(reason)}
        )

        error
    end
  end

  @doc """
  Backfills the Inactivity Reason: one run of the sync over every inactive
  Member's customer. Run once after deploying the reason, against the
  running release:

      bin/dhc rpc 'Dhc.StripeSync.backfill_inactivity_reasons() |> IO.inspect()'

  A Member Stripe still covers is marked active again, as any sync would.
  """
  @spec backfill_inactivity_reasons() :: {:ok, sync_summary() | :no_targets} | {:error, term()}
  def backfill_inactivity_reasons do
    case Repository.inactive_customer_ids() do
      # `run_sync([])` would fall back to the stale-customer targets.
      [] -> {:ok, :no_targets}
      customer_ids -> run_sync(customer_ids)
    end
  end

  defp verify_targets([]) do
    Logger.info("[stripe-sync] No target customers found for sync")
    {:ok, :no_targets}
  end

  defp verify_targets(_), do: :ok

  defp sync_all_customers(target_ids, subscriptions, scanned, price_ids) do
    found_customer_ids = Map.keys(subscriptions)
    missing_customer_ids = target_ids -- found_customer_ids

    Logger.info("[stripe-sync] Subscription scan results",
      target_count: length(target_ids),
      found_count: length(found_customer_ids),
      missing_count: length(missing_customer_ids),
      missing_customer_ids: missing_customer_ids
    )

    initial_summary = %{
      target_customers: length(target_ids),
      stripe_subscriptions_scanned: scanned,
      processed: 0,
      updated: 0,
      failed: 0,
      inactive: 0,
      paused: 0,
      active: 0,
      unchanged: 0
    }

    summary =
      Enum.reduce(target_ids, initial_summary, fn customer_id, acc ->
        subs = Map.get(subscriptions, customer_id)

        case sync_customer(customer_id, subs, price_ids) do
          {:ok, action} when action in [:inactive, :paused, :active] ->
            %{acc | processed: acc.processed + 1, updated: acc.updated + 1}
            |> Map.update!(action, &(&1 + 1))

          {:error, reason} ->
            Logger.error(
              "[stripe-sync] Error syncing customer #{customer_id}: #{inspect(reason)}",
              customer_id: customer_id
            )

            Sentry.capture_message("Error syncing Stripe data for customer",
              level: :error,
              extra: %{customer_id: customer_id, reason: inspect(reason)}
            )

            %{acc | processed: acc.processed + 1, failed: acc.failed + 1}
        end
      end)

    Logger.info("[stripe-sync] Completed stripe sync batch",
      target_customers: summary.target_customers,
      stripe_subscriptions_scanned: summary.stripe_subscriptions_scanned,
      processed: summary.processed,
      updated: summary.updated,
      failed: summary.failed,
      inactive: summary.inactive,
      paused: summary.paused,
      active: summary.active,
      unchanged: summary.unchanged
    )

    summary
  end
end
