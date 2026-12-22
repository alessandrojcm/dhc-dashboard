defmodule Dhc.Membership.Reactivation do
  @moduledoc """
  Stripe choreography for reactivating an inactive member (ALE-251).

  Creates fresh monthly + annual membership subscriptions against the
  member's previously saved SEPA Direct Debit payment method and confirms
  both first invoices off-session. The member's existing mandate is reused —
  no mandate or confirmation token is collected from them. Because the
  subscription's first PaymentIntent carries `setup_future_usage`, Stripe
  requires acceptance metadata on confirm; we send
  `customer_acceptance[type=offline]` (operator-initiated charge under the
  standing agreement) rather than fabricating online acceptance details.

  Billing semantics (verified against Stripe's current docs, see ALE-251):

  * `payment_behavior: default_incomplete` leaves the subscription
    `incomplete` with a PaymentIntent on its first invoice; confirming that
    intent activates the subscription.
  * The monthly subscription matches signup billing from the selected start
    date: billing before a future start is deferred, the first paid invoice is
    prorated from that date through the first day of the following month, then
    full monthly periods bill from that anchor.
  * The annual subscription keeps signup semantics by default (`prorated_now`,
    ALE-253): anchored at next January 7 via `billing_cycle_anchor_config`, so
    its immediate prorated invoice is "the annual fee charged for the
    remainder of this year".
  * In `deferred_next_year` mode (ALE-253) the annual subscription is created
    immediately but with a free trial ending at that same next-January anchor:
    it goes live as `trialing` — no first invoice exists yet, so there is
    nothing to confirm and nothing is charged today. This stays safe across
    sync runs because the Stripe sync accepts trialing coverage for a price
    (ALE-250).
  * SEPA settles asynchronously: a confirmed intent reports `processing`,
    which surfaces as a pending outcome, not a failure.

  A leftover `unpaid` membership subscription (`attrs.unpaid_subscriptions`,
  from `Dhc.Membership`'s guard) is written off once the saved method and
  prices are known and before anything is created: it is cancelled — with
  `Dhc.Membership.InactivityReason.unpaid_write_off_comment/0`, so a
  reactivation that then fails still reads as payment failed rather than
  cancelled — and only then are its open invoices marked uncollectible
  (marking first would return the subscription to `active`). Each step
  carries a key derived from the subscription or invoice id, and the guard
  hands back written-off subscriptions on a retry so invoices a failed
  attempt left open are still marked.

  Retries are idempotent: every mutating call carries an idempotency key
  derived from member id + requested start date (+ call suffix), so a replay
  returns Stripe's stored response instead of duplicating subscriptions. The
  annual subscription's key also names the annual fee mode (ALE-253), because
  its request differs by mode; the monthly key does not, so switching modes
  after a partial failure replays the monthly subscription instead of buying
  another. `Dhc.Membership`'s guard passes subscriptions a replay cannot reach
  (another mode's annual, or one older than Stripe keeps its keys) as
  `existing_subscriptions`.

  This module deliberately mirrors `Dhc.Invitations.StripePayment`'s proven
  form-encoding and outcome vocabulary while staying independent of the
  invitation domain: different metadata keys, different idempotency
  namespace, no mandate collection, and no acceptance-attempt progress
  persistence.
  """

  alias Dhc.Membership.BillingAnchors
  alias Dhc.Membership.InactivityReason
  alias Dhc.Stripe.LookupKeys
  alias Dhc.Stripe.Operations
  alias Dhc.Stripe.SubscriptionPayment

  require Logger

  @metadata_purpose "membership-reactivation"
  @currency "EUR"

  # Shared with Dhc.Membership's guard so it can recognise subscriptions
  # created by this command.
  @doc false
  def purpose, do: @metadata_purpose

  @type outcome :: :ok | {:pending, map()} | {:error, term()}

  @spec activate(map()) ::
          {:ok, map()} | {:error, :no_saved_payment_method | :stripe_error}
  def activate(
        %{customer_id: customer_id, member_id: member_id, start_date: %Date{} = start_date} =
          attrs
      ) do
    annual_fee_mode = Map.get(attrs, :annual_fee_mode, :prorated_now)

    result =
      with {:ok, payment_method_id} <- find_saved_sepa_method(customer_id),
           {:ok, prices} <- membership_prices(),
           :ok <- write_off_unpaid_subscriptions(attrs),
           {:ok, monthly, monthly_created?} <-
             existing_or_create_subscription(
               :monthly,
               customer_id,
               payment_method_id,
               prices.monthly,
               start_date,
               attrs
             ) do
        finish_activation(
          {monthly, monthly_created?},
          customer_id,
          payment_method_id,
          prices.annual,
          start_date,
          attrs,
          annual_fee_mode,
          member_id
        )
      end

    handle_activation_result(result, attrs, customer_id)
  end

  def activate(_attrs), do: {:error, :stripe_error}

  defp handle_activation_result({:ok, _result} = success, _attrs, _customer_id), do: success

  defp handle_activation_result(
         {:error, :no_saved_payment_method} = error,
         _attrs,
         _customer_id
       ),
       do: error

  defp handle_activation_result({:error, reason}, attrs, customer_id) do
    Logger.error(
      "[membership.reactivation] Reactivation failed: #{inspect(reason)}",
      member_id: Map.get(attrs, :member_id),
      customer_id: customer_id,
      reason: inspect(reason)
    )

    {:error, :stripe_error}
  end

  defp finish_activation(
         {monthly, monthly_created?},
         customer_id,
         payment_method_id,
         annual_price_id,
         start_date,
         attrs,
         annual_fee_mode,
         member_id
       ) do
    monthly_outcome =
      if monthly_created?,
        do: maybe_confirm_first_invoice(monthly, payment_method_id, attrs),
        else: :ok

    with :ok <- continue_after_outcome(monthly_outcome),
         {:ok, annual, annual_created?} <-
           existing_or_create_subscription(
             :annual,
             customer_id,
             payment_method_id,
             annual_price_id,
             start_date,
             attrs
           ) do
      annual_outcome =
        if annual_created?,
          do: annual_outcome(annual, payment_method_id, attrs, annual_fee_mode),
          else: :ok

      {:ok,
       build_result(member_id, monthly, annual, combine_outcomes(monthly_outcome, annual_outcome))}
    end
  end

  # Deferred annual (ALE-253): created with a trial ending at next January's
  # anchor, so it is trialing with no first invoice — nothing to confirm and
  # nothing charged today. Prorated-now keeps the initial-release confirm.
  defp annual_outcome(_annual, _payment_method_id, _attrs, :deferred_next_year), do: :ok

  defp annual_outcome(annual, payment_method_id, attrs, :prorated_now) do
    maybe_confirm_first_invoice(annual, payment_method_id, attrs)
  end

  @doc """
  Computes what a reactivation starting on `start_date` would charge, via
  Stripe's invoice-preview machinery — the same endpoint signup pricing uses
  — so the operator sees exact amounts before confirming (ALE-254). No local
  arithmetic: Stripe prices the hypothetical subscriptions.

  The preview parameters mirror `activate/1` exactly:

  * Monthly first paid invoice prorated from the selected start date through
    the first day of the following month, with full recurring periods beginning
    at that anchor. A future start contributes nothing to `dueToday`.
  * Annual first invoice prorated to the next January 7 anchor. The actual
    subscription resolves `billing_cycle_anchor_config` to that date at the
    CREATION time-of-day UTC (verified against real Stripe), so the preview
    passes the same resolved timestamp instead of midnight.
  * Recurring fees come from previews dated at each period start, which
    return the full upcoming period's subtotal.
  * In `deferred_next_year` mode (ALE-253) the annual subscription has no
    first invoice — nothing annual is charged today, so `dueToday` covers
    only the monthly subscription while `annualFee` still previews the full
    fee that will bill at the January anchor.

  It also returns the civil dates (`YYYY-MM-DD`, UTC like the anchors) each
  subscription is anchored to, from the same `Dhc.Membership.BillingAnchors`
  dates the command sends Stripe: `monthlyBillingStart` is the 1st of the
  month after `start_date`, and `annualBillingStart` is the next 7 January
  after today in both annual fee modes (the prorated config resolves to it;
  the deferred trial ends on it). They are returned even for a kind whose
  coverage is already active, which the command would not recreate.

  `now` is the one clock reading the whole preview uses; callers pass the
  current time (tests pin it).

  Any Stripe failure aborts the whole computation with `{:error,
  :stripe_error}`; the UI hides the amounts and keeps the form usable.
  """
  @spec preview_amounts(
          Date.t(),
          :prorated_now | :deferred_next_year,
          [:monthly | :annual],
          DateTime.t()
        ) ::
          {:ok,
           %{
             dueToday: %{amount: non_neg_integer(), currency: String.t(), precision: 2},
             proratedMonthlyPrice: %{
               amount: non_neg_integer(),
               currency: String.t(),
               precision: 2
             },
             proratedAnnualPrice: %{
               amount: non_neg_integer(),
               currency: String.t(),
               precision: 2
             },
             monthlyFee: %{amount: non_neg_integer(), currency: String.t(), precision: 2},
             annualFee: %{amount: non_neg_integer(), currency: String.t(), precision: 2},
             monthlyBillingStart: String.t(),
             annualBillingStart: String.t()
           }}
          | {:error, :stripe_error}
  def preview_amounts(
        %Date{} = start_date,
        annual_fee_mode \\ :prorated_now,
        active_kinds \\ [],
        %DateTime{} = now \\ DateTime.utc_now()
      ) do
    # membership_prices/0 models internal failure shapes for activate/1's
    # logging; a preview must collapse every Stripe failure into the single
    # error the API contract exposes (a partial price list is as useless as
    # no amounts at all).
    case membership_prices() do
      {:ok, prices} ->
        run_amount_previews(prices, start_date, annual_fee_mode, active_kinds, now)

      {:error, reason} ->
        Logger.error("[membership.reactivation] Membership price lookup failed",
          reason: inspect(reason)
        )

        {:error, :stripe_error}
    end
  end

  defp run_amount_previews(prices, %Date{} = start_date, mode, active_kinds, now) do
    today = utc_date(now)

    # Each mode mirrors its own creation-time parameters: prorated resolves
    # billing_cycle_anchor_config to creation time-of-day; deferred pins
    # trial_end to midnight of the same January date.
    annual_anchor =
      if mode == :deferred_next_year,
        do: annual_trial_end_unix(today),
        else: BillingAnchors.config_anchor_unix(:annual, now)

    monthly_anchor = monthly_anchor_unix(start_date)

    # The prorated-now annual first invoice exists only in that mode; in
    # deferred mode there is no annual charge today to preview.
    monthly_calls =
      if :monthly in active_kinds do
        []
      else
        [
          monthly_initial: fn ->
            preview_invoice(
              prices.monthly,
              monthly_preview_opts(start_date, monthly_anchor, today)
            )
          end,
          monthly_recurring: fn ->
            preview_invoice(prices.monthly, start_date: monthly_anchor)
          end
        ]
      end

    annual_calls =
      if :annual in active_kinds do
        []
      else
        [
          annual_recurring: fn ->
            preview_invoice(prices.annual, start_date: annual_anchor)
          end
        ] ++
          if mode == :prorated_now do
            [
              annual_initial: fn ->
                preview_invoice(prices.annual, billing_cycle_anchor: annual_anchor)
              end
            ]
          else
            []
          end
      end

    calls = monthly_calls ++ annual_calls

    calls
    |> Task.async_stream(
      fn {name, preview} -> {name, preview.()} end,
      ordered: false,
      timeout: :infinity
    )
    |> collect_previews()
    |> build_amounts(start_date, today)
  end

  defp monthly_preview_opts(start_date, monthly_anchor, today) do
    opts = [billing_cycle_anchor: monthly_anchor]

    if Date.compare(start_date, today) == :gt,
      do: [{:start_date, date_to_unix(start_date)} | opts],
      else: opts
  end

  defp preview_invoice(price_id, date_opts) do
    form =
      Map.merge(
        %{
          "subscription_details[items][0][price]" => price_id,
          "subscription_details[items][0][quantity]" => "1"
        },
        Map.new(date_opts, fn {key, unix} ->
          {"subscription_details[#{key}]", Integer.to_string(unix)}
        end)
      )

    case Operations.post_invoices_create_preview(form) do
      {:ok, invoice} -> {:ok, invoice}
      {:error, reason} -> {:error, {:invoice_preview_failed, reason}}
    end
  end

  # Fails the whole computation on the first unsuccessful preview; a partial
  # amount summary would be worse than none. Results are keyed by call name —
  # the stream is unordered.
  defp collect_previews(stream) do
    Enum.reduce_while(stream, %{}, fn
      {:ok, {name, {:ok, invoice}}}, acc ->
        {:cont, Map.put(acc, name, invoice)}

      {:ok, {name, {:error, reason}}}, _acc ->
        Logger.error("[membership.reactivation] Invoice preview failed",
          kind: name,
          reason: inspect(reason)
        )

        {:halt, {:error, :stripe_error}}

      {:exit, reason}, _acc ->
        Logger.error("[membership.reactivation] Invoice preview task exited",
          reason: inspect(reason)
        )

        {:halt, {:error, :stripe_error}}
    end)
  end

  defp build_amounts({:error, :stripe_error}, _start_date, _today), do: {:error, :stripe_error}

  # `annual_initial` is present only in prorated-now mode; its absence is
  # the deferred mode's "nothing annual is charged today" (ALE-253).
  defp build_amounts(previews, start_date, today) when is_map(previews) do
    monthly_first = Map.get(previews, :monthly_initial, %{})
    monthly_recurring = Map.get(previews, :monthly_recurring, %{})
    annual_first = Map.get(previews, :annual_initial, %{})
    annual_recurring = Map.get(previews, :annual_recurring, %{})

    annual_due_today = invoice_amount(annual_first, "amount_due")

    monthly_due_today =
      if Date.compare(start_date, today) == :gt,
        do: 0,
        else: invoice_amount(monthly_first, "amount_due")

    {:ok,
     %{
       dueToday: money(monthly_due_today + annual_due_today),
       proratedMonthlyPrice: money(invoice_amount(monthly_first, "amount_due")),
       proratedAnnualPrice: money(annual_due_today),
       monthlyFee: money(invoice_amount(monthly_recurring, "subtotal")),
       annualFee: money(invoice_amount(annual_recurring, "subtotal")),
       monthlyBillingStart: Date.to_iso8601(BillingAnchors.monthly_start(start_date)),
       annualBillingStart: Date.to_iso8601(BillingAnchors.annual_start(today))
     }}
  end

  defp invoice_amount(invoice, key), do: Map.get(invoice, key, 0) || 0

  defp money(amount),
    do: %{amount: amount, currency: @currency, precision: 2}

  # Deferred annual's trial_end must be byte-stable across retries: a
  # repeated request encoding a different timestamp under the same
  # idempotency key is rejected by Stripe with 400 (caught by the real-Stripe
  # integration test). Midnight UTC keeps the renewal on the same January
  # anchor while making the form deterministic for the whole billing year.
  defp annual_trial_end_unix(today),
    do: BillingAnchors.midnight_unix(BillingAnchors.annual_start(today))

  defp monthly_anchor_unix(start_date),
    do: BillingAnchors.midnight_unix(BillingAnchors.monthly_start(start_date))

  # Lists the customer's saved SEPA debit methods. Any listed method is
  # usable: it carries the mandate from when the member paid by card-free
  # signup, so off-session confirmation works without re-collecting anything.
  defp find_saved_sepa_method(customer_id) do
    case saved_sepa_method(customer_id) do
      {:ok, %{id: payment_method_id}} -> {:ok, payment_method_id}
      {:ok, nil} -> {:error, :no_saved_payment_method}
      {:error, reason} -> {:error, reason}
    end
  end

  @doc """
  Summarises the customer's first saved SEPA debit method (the one a
  reactivation would charge). `{:ok, nil}` when none exists; this is a normal
  outcome for the preview read (ALE-252), not an error.
  """
  @spec saved_sepa_method(String.t()) ::
          {:ok,
           %{
             id: String.t(),
             last4: String.t() | nil,
             bank_code: String.t() | nil,
             country: String.t() | nil
           }}
          | {:ok, nil}
          | {:error, :stripe_error}
  def saved_sepa_method(customer_id) do
    case Operations.get_customers_customer_payment_methods(customer_id, %{},
           type: "sepa_debit",
           limit: 10
         ) do
      {:ok, %{"data" => [%{"id" => payment_method_id} = method | _]}}
      when is_binary(payment_method_id) ->
        {:ok, summarise_sepa_method(method)}

      {:ok, %{"data" => []}} ->
        {:ok, nil}

      {:error, reason} ->
        Logger.error("[membership.reactivation] Saved SEPA method lookup failed",
          customer_id: customer_id,
          reason: inspect(reason)
        )

        {:error, :stripe_error}

      other ->
        Logger.error("[membership.reactivation] Unexpected saved-method response",
          customer_id: customer_id,
          reason: inspect(other)
        )

        {:error, :stripe_error}
    end
  end

  defp summarise_sepa_method(%{"id" => id} = method) do
    sepa_debit = Map.get(method, "sepa_debit", %{})

    %{
      id: id,
      last4: Map.get(sepa_debit, "last4"),
      bank_code: Map.get(sepa_debit, "bank_code"),
      country: Map.get(sepa_debit, "country")
    }
  end

  defp membership_prices do
    with {:ok, monthly} <- price_for_lookup_key(LookupKeys.monthly()),
         {:ok, annual} <- price_for_lookup_key(LookupKeys.annual()) do
      {:ok, %{monthly: monthly, annual: annual}}
    end
  end

  defp price_for_lookup_key(lookup_key) do
    case Operations.get_prices(%{}, lookup_keys: [lookup_key], active: true, limit: 1) do
      {:ok, %{"data" => [%{"id" => price_id} | _]}} when is_binary(price_id) ->
        {:ok, price_id}

      {:ok, %{"data" => []}} ->
        Logger.error("[membership.reactivation] No active Stripe price for lookup key",
          lookup_key: lookup_key
        )

        {:error, {:price_not_found, lookup_key}}

      {:error, reason} ->
        {:error, {:stripe, reason}}

      _ ->
        {:error, {:invalid_price_response, lookup_key}}
    end
  end

  defp write_off_unpaid_subscriptions(attrs) do
    attrs
    |> Map.get(:unpaid_subscriptions, [])
    |> each_until_error(&write_off_unpaid_subscription/1)
  end

  defp write_off_unpaid_subscription(%{"id" => subscription_id} = subscription) do
    with :ok <- cancel_unpaid_subscription(subscription),
         {:ok, invoice_ids} <- open_invoice_ids(subscription_id) do
      each_until_error(invoice_ids, &mark_invoice_uncollectible/1)
    end
  end

  # Runs `step` over `items` in order, stopping at the first error.
  defp each_until_error(items, step) do
    Enum.reduce_while(items, :ok, fn item, :ok ->
      case step.(item) do
        :ok -> {:cont, :ok}
        {:error, reason} -> {:halt, {:error, reason}}
      end
    end)
  end

  # Already cancelled by an earlier attempt: only its invoices remain.
  defp cancel_unpaid_subscription(%{"status" => "canceled"}), do: :ok

  defp cancel_unpaid_subscription(%{"id" => subscription_id}) do
    form = %{
      "invoice_now" => false,
      "prorate" => false,
      "cancellation_details[comment]" => InactivityReason.unpaid_write_off_comment()
    }

    case Operations.delete_subscriptions_subscription_exposed_id(subscription_id, form,
           idempotency_key: "membership-write-off:#{subscription_id}:cancel"
         ) do
      {:ok, _subscription} -> :ok
      {:error, reason} -> {:error, {:unpaid_subscription_cancel_failed, subscription_id, reason}}
    end
  end

  defp open_invoice_ids(subscription_id) do
    case Operations.get_invoices(%{}, subscription: subscription_id, status: "open", limit: 100) do
      {:ok, %{"data" => invoices}} when is_list(invoices) ->
        {:ok, Enum.map(invoices, & &1["id"])}

      {:error, reason} ->
        {:error, {:open_invoice_lookup_failed, subscription_id, reason}}

      other ->
        {:error, {:open_invoice_lookup_failed, subscription_id, other}}
    end
  end

  defp mark_invoice_uncollectible(invoice_id) do
    case Operations.post_invoices_invoice_mark_uncollectible(invoice_id, %{},
           idempotency_key: "membership-write-off:#{invoice_id}:mark-uncollectible"
         ) do
      {:ok, _invoice} -> :ok
      {:error, reason} -> {:error, {:invoice_write_off_failed, invoice_id, reason}}
    end
  end

  defp existing_or_create_subscription(
         kind,
         customer_id,
         payment_method_id,
         price_id,
         start_date,
         attrs
       ) do
    case get_in(attrs, [:existing_subscriptions, kind]) do
      %{"id" => subscription_id} = subscription when is_binary(subscription_id) ->
        {:ok, subscription, false}

      _missing ->
        case create_subscription(
               kind,
               customer_id,
               payment_method_id,
               price_id,
               start_date,
               attrs
             ) do
          {:ok, subscription} -> {:ok, subscription, true}
          {:error, reason} -> {:error, reason}
        end
    end
  end

  defp create_subscription(kind, customer_id, payment_method_id, price_id, start_date, attrs) do
    # NOTE: the operator principal id is deliberately NOT part of this
    # request. Idempotency keys are scoped to member + start date (ALE-251),
    # plus the fee mode for the annual, and Stripe rejects key reuse with a
    # modified body — including the operator would turn every retry from a
    # different session into a spurious 400.
    form =
      (SubscriptionPayment.request_fields(customer_id, price_id) ++
         [
           {"default_payment_method", payment_method_id},
           {"metadata[purpose]", @metadata_purpose},
           {"metadata[reactivation_start_date]", Date.to_iso8601(start_date)},
           {"metadata[member_id]", Map.get(attrs, :member_id)},
           {"metadata[kind]", Atom.to_string(kind)}
         ])
      |> add_billing_anchor(kind, start_date, annual_fee_mode(attrs))

    case Operations.post_subscriptions(Map.new(form),
           idempotency_key: subscription_key(kind, attrs)
         ) do
      {:ok, subscription} ->
        {:ok, subscription}

      {:error, reason} ->
        Logger.error("[membership.reactivation] Subscription creation failed",
          kind: kind,
          customer_id: customer_id,
          reason: inspect(reason)
        )

        {:error, {:subscription_creation_failed, kind, reason}}
    end
  end

  # Monthly matches signup from the selected start date: a future start defers
  # billing until then, Stripe charges the prorated period from that date to the
  # following month's first day, and full monthly periods renew from that
  # anchor. Annual depends on the chosen fee mode (ALE-253).
  defp add_billing_anchor(form, :monthly, start_date, _mode) do
    anchored =
      [
        {"billing_cycle_anchor", Integer.to_string(monthly_anchor_unix(start_date))}
        | form
      ]

    if Date.compare(start_date, Date.utc_today()) == :gt,
      do: [{"trial_end", Integer.to_string(date_to_unix(start_date))} | anchored],
      else: anchored
  end

  defp add_billing_anchor(form, :annual, _start_date, :deferred_next_year) do
    [{"trial_end", Integer.to_string(annual_trial_end_unix(Date.utc_today()))} | form]
  end

  defp add_billing_anchor(form, :annual, _start_date, :prorated_now) do
    BillingAnchors.subscription_anchor_config(:annual) ++ form
  end

  defp maybe_confirm_first_invoice(subscription, payment_method_id, attrs) do
    case SubscriptionPayment.payment_intent_id(subscription) do
      nil -> SubscriptionPayment.validate_paid_invoice(subscription)
      payment_intent_id -> confirm_payment_intent(payment_intent_id, payment_method_id, attrs)
    end
  end

  # Off-session confirm against the saved method. The subscription's first
  # PaymentIntent carries `setup_future_usage`, and real Stripe rejects a
  # sepa_debit confirm for such intents unless acceptance metadata is
  # supplied ("When confirming a PaymentIntent with a `sepa_debit`
  # PaymentMethod and `setup_future_usage`, `mandate_data` is required").
  #
  # We satisfy that with `customer_acceptance[type=offline]`: the charge
  # happens under the member's EXISTING mandate (operator-initiated, no
  # browser session), so no new acceptance evidence is collected from the
  # member. This is verified against Stripe test mode — see ALE-251.
  defp confirm_payment_intent(payment_intent_id, payment_method_id, attrs) do
    form = %{
      "payment_method" => payment_method_id,
      "mandate_data[customer_acceptance][type]" => "offline"
    }

    case Operations.post_payment_intents_intent_confirm(payment_intent_id, form,
           idempotency_key: idempotency_key(attrs, "payment-intent-#{payment_intent_id}")
         ) do
      {:ok, payment_intent} -> payment_intent_outcome(payment_intent)
      {:error, reason} -> {:error, {:payment_intent_confirm_failed, payment_intent_id, reason}}
    end
  end

  # Reactivation's mapping of each PaymentIntent state. The intent was just
  # confirmed off-session, so anything other than success is reported to the
  # operator as a pending outcome; an intent still awaiting confirmation or
  # with an unknown status is terminal for this command.
  defp payment_intent_outcome(payment_intent) do
    case SubscriptionPayment.classify_payment_intent(payment_intent) do
      :succeeded ->
        :ok

      {:processing, id} ->
        pending(id, "pending", nil)

      {:requires_action, id, action_type} ->
        pending(id, "needs_action", action_type)

      {:failed, id, status} ->
        pending(id, "terminal", status)

      {:unrecognized, id, status} ->
        pending(id, "terminal", status)

      {:requires_confirmation, id} ->
        pending(id, "terminal", "requires_confirmation")

      :invalid ->
        {:error, :invalid_payment_intent_response}
    end
  end

  defp pending(id, state, detail) do
    {:pending,
     %{
       "payment_state" => state,
       "payment_intent_id" => id,
       "payment_detail" => detail
     }}
  end

  # A pending SEPA submission must not abort the flow — the annual
  # subscription still has to be created before the combined result is
  # reported. Terminal pendings keep flowing to the response so the operator
  # sees the charge did not go through.
  defp continue_after_outcome(:ok), do: :ok
  defp continue_after_outcome({:pending, _state}), do: :ok
  defp continue_after_outcome(outcome), do: outcome

  defp combine_outcomes(:ok, :ok), do: :ok
  defp combine_outcomes(:ok, {:pending, _state} = annual), do: annual
  defp combine_outcomes({:pending, _state} = monthly, :ok), do: monthly

  defp combine_outcomes({:pending, _} = monthly, {:pending, _}),
    do: monthly

  defp build_result(member_id, monthly, annual, outcome) do
    %{
      memberId: member_id,
      paymentState: payment_state(outcome),
      monthlySubscriptionId: resource_id(monthly),
      annualSubscriptionId: resource_id(annual)
    }
  end

  defp payment_state(:ok), do: "succeeded"

  defp payment_state({:pending, %{"payment_state" => state}}) when is_binary(state), do: state

  defp utc_date(now), do: now |> DateTime.shift_zone!("Etc/UTC") |> DateTime.to_date()

  defp date_to_unix(date) do
    date |> DateTime.new!(~T[00:00:00], "Etc/UTC") |> DateTime.to_unix()
  end

  # Only the annual subscription depends on the annual fee mode (ALE-253), so
  # only its key carries it: switching modes sends a fresh annual request. The
  # monthly request is the same in both modes and must keep one key, or a retry
  # that switches modes after the annual step failed buys a second monthly.
  defp subscription_key(:annual, attrs),
    do: idempotency_key(attrs, "#{annual_fee_mode(attrs)}:subscription-annual")

  defp subscription_key(:monthly, attrs), do: idempotency_key(attrs, "subscription-monthly")

  defp idempotency_key(attrs, suffix) do
    "membership-reactivate:#{Map.fetch!(attrs, :member_id)}:#{Date.to_iso8601(Map.fetch!(attrs, :start_date))}:#{suffix}"
  end

  defp annual_fee_mode(attrs), do: Map.get(attrs, :annual_fee_mode, :prorated_now)

  defp resource_id(%{"id" => id}) when is_binary(id), do: id
  defp resource_id(_resource), do: nil
end
