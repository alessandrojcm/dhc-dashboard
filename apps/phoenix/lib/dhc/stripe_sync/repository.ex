defmodule Dhc.StripeSync.Repository do
  @moduledoc """
  Repository module for Stripe Membership sync persistence.

  This module owns the Ecto queries that read stale Membership targets, cache
  Stripe Settings, and apply Membership status changes. `Dhc.StripeSync` keeps
  the orchestration and Stripe API implementation; this repository keeps data
  locality for the Postgres implementation.
  """

  import Ecto.Query

  alias Dhc.Auth
  alias Dhc.MemberProfiles.MemberProfile
  alias Dhc.Membership.InactivityReason
  alias Dhc.Repo
  alias Dhc.UserProfiles.UserProfile

  @price_setting_key "stripe_membership_price_ids"

  @doc """
  Returns Stripe customer IDs for Members whose payment data is stale.
  """
  @spec get_stale_customer_ids(DateTime.t()) :: [String.t()]
  def get_stale_customer_ids(stale_before) do
    query =
      from up in "user_profiles",
        join: mp in MemberProfile,
        on: mp.user_profile_id == up.id,
        where: not is_nil(up.customer_id) and up.customer_id != "",
        where: is_nil(mp.last_payment_date) or mp.last_payment_date < ^stale_before,
        select: up.customer_id

    Repo.all(query)
  end

  @doc """
  Returns the Stripe customer IDs of every inactive Member, for the
  Inactivity Reason backfill.
  """
  @spec inactive_customer_ids() :: [String.t()]
  def inactive_customer_ids do
    from(up in UserProfile,
      join: mp in MemberProfile,
      on: mp.user_profile_id == up.id,
      where: up.is_active == false and not is_nil(up.customer_id) and up.customer_id != "",
      distinct: true,
      select: up.customer_id
    )
    |> Repo.all()
  end

  @doc """
  Fetches the cached Stripe Membership price setting.
  """
  @spec fetch_cached_price_id() :: %{value: String.t(), updated_at: DateTime.t() | nil} | nil
  def fetch_cached_price_id do
    query =
      from s in "settings",
        where: s.key == ^@price_setting_key,
        select: %{value: s.value, updated_at: s.updated_at}

    Repo.one(query)
  end

  @doc """
  Upserts the cached Stripe Membership price setting.
  """
  @spec upsert_price_id_cache(String.t()) :: :ok
  def upsert_price_id_cache(price_id) do
    now = DateTime.utc_now() |> DateTime.truncate(:second)

    query =
      from s in "settings",
        where: s.key == @price_setting_key,
        select: s.id

    case Repo.one(query) do
      nil ->
        Repo.insert_all("settings", [
          [
            key: @price_setting_key,
            value: price_id,
            type: "text",
            created_at: now,
            updated_at: now
          ]
        ])

      _ ->
        Repo.update_all(
          from(s in "settings", where: s.key == ^@price_setting_key),
          set: [value: price_id, updated_at: now]
        )
    end

    :ok
  end

  @doc """
  Marks all profiles for the Stripe customer inactive, recording the
  Inactivity Reason in the same update.
  """
  @spec mark_customer_inactive(String.t(), InactivityReason.t()) ::
          {:ok, non_neg_integer()} | {:error, term()}
  def mark_customer_inactive(customer_id, inactivity_reason) do
    profile_ids = user_profile_ids_for_customer(customer_id)

    case Auth.apply_member_access(profile_ids, false, inactivity_reason: inactivity_reason) do
      :ok -> {:ok, length(profile_ids)}
      {:error, reason} -> {:error, reason}
    end
  end

  @doc """
  Marks all Member profiles for the Stripe customer paused until the resume
  date. A paused Membership keeps club access, so access is (re)applied
  through `Dhc.Auth.apply_member_access/3`, which also clears any
  Inactivity Reason. Both writes run in one transaction.
  """
  @spec mark_customer_paused(String.t(), DateTime.t() | nil) :: :ok | {:error, term()}
  def mark_customer_paused(customer_id, resume_date) do
    Repo.transaction(fn ->
      profile_ids = user_profile_ids_for_customer(customer_id)
      update_member_profiles(profile_ids, set: [subscription_paused_until: resume_date])
      apply_member_access!(profile_ids, true)
      :ok
    end)
    |> case do
      {:ok, :ok} -> :ok
      {:error, reason} -> {:error, reason}
    end
  end

  @doc """
  Marks all profiles for the Stripe customer active and updates Membership dates.

  Both writes run in a single `Repo.transaction/1` so a partial failure
  (one `update_all` succeeds, the other raises) rolls the first back and
  the whole call fails atomically — the Stripe sync retry then re-runs
  both against a clean state instead of a half-applied one.
  """
  @spec mark_customer_active(String.t(), DateTime.t() | nil, DateTime.t() | nil) ::
          :ok | {:error, term()}
  def mark_customer_active(customer_id, last_payment_date, ended_at) do
    Repo.transaction(fn ->
      customer_id
      |> user_profile_ids_for_customer()
      |> update_member_profiles(
        set: [
          subscription_paused_until: nil,
          last_payment_date: last_payment_date,
          membership_end_date: ended_at
        ]
      )

      try do
        customer_id
        |> user_profile_ids_for_customer()
        |> apply_member_access!(true)
      rescue
        e -> Repo.rollback({:is_active_update_failed, e})
      end

      :ok
    end)
    |> case do
      {:ok, :ok} -> :ok
      {:error, reason} -> {:error, reason}
    end
  end

  defp user_profile_ids_for_customer(customer_id) do
    from(up in UserProfile,
      where: up.customer_id == ^customer_id,
      order_by: up.id,
      select: up.id
    )
    |> Repo.all()
  end

  defp update_member_profiles([], _updates), do: :ok

  defp update_member_profiles(user_profile_ids, updates) do
    from(mp in MemberProfile,
      where: mp.user_profile_id in ^user_profile_ids
    )
    |> Repo.update_all(updates)

    :ok
  end

  defp apply_member_access!(profile_ids, is_active) do
    Enum.each(profile_ids, fn profile_id ->
      case Auth.apply_member_access(profile_id, is_active) do
        :ok -> :ok
        {:error, reason} -> Repo.rollback({:is_active_update_failed, reason})
      end
    end)
  end
end
