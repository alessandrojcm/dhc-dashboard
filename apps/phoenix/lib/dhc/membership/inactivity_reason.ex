defmodule Dhc.Membership.InactivityReason do
  @moduledoc """
  Derives a Member's Inactivity Reason from their Stripe membership
  subscriptions: why they have no club access.

    * `:cancelled` — the Member chose to leave. Stripe records
      `cancellation_requested` for a Billing Portal cancellation and for one
      the committee makes at the Member's request alike; a disputed charge
      (`payment_disputed`) counts too, because the club does not re-engage
      after a chargeback.
    * `:payment_failed` — Stripe exhausted its retries: the subscription was
      cancelled with reason `payment_failed`, or it is `unpaid` (subscriptions
      left in that status before the club's Stripe setting changed to cancel).
    * `:unknown` — anything Stripe cannot vouch for: a cancellation without a
      reason (old subscriptions), no subscription at all, or legacy Members.
      Never guessed.

  Only the prices the Member lacks coverage for are read. For each, the most
  recently ended subscription decides (an `unpaid` one has not ended, so it
  is the most recent; `incomplete_expired` signup attempts are ignored).
  Across prices, cancelled wins, then payment failed: a Member who cancelled
  only their monthly subscription is cancelled.

  Reactivation cancels a leftover `unpaid` subscription before creating new
  ones, which Stripe records as `cancellation_requested`. It marks that
  cancellation with `unpaid_write_off_comment/0`, so the write-off still
  reads as a failed payment if the reactivation does not go through.
  """

  @type t :: :cancelled | :payment_failed | :unknown

  @unpaid_write_off_comment "Unpaid membership written off before reactivation"

  @doc """
  The `cancellation_details[comment]` reactivation sends when it cancels a
  leftover `unpaid` subscription.
  """
  @spec unpaid_write_off_comment() :: String.t()
  def unpaid_write_off_comment, do: @unpaid_write_off_comment

  @doc """
  The Inactivity Reason for a Member whose `missing_price_ids` lack coverage,
  from every subscription Stripe lists for them (any status), or `nil` when
  Stripe listed none.
  """
  @spec derive([map()] | nil, [String.t()]) :: t()
  def derive(nil, _missing_price_ids), do: :unknown

  def derive(subscriptions, missing_price_ids) when is_list(subscriptions) do
    reasons =
      Enum.map(missing_price_ids, fn price_id ->
        subscriptions
        |> Enum.filter(&(price_id(&1) == price_id and ended?(&1)))
        |> Enum.max_by(&ended_order/1, fn -> nil end)
        |> classify()
      end)

    cond do
      :cancelled in reasons -> :cancelled
      :payment_failed in reasons -> :payment_failed
      true -> :unknown
    end
  end

  defp price_id(subscription),
    do: get_in(subscription, ["items", "data", Access.at(0), "price", "id"])

  defp ended?(%{"status" => status}), do: status in ["canceled", "unpaid"]
  defp ended?(_subscription), do: false

  # `unpaid` sorts after every cancellation: it has not ended yet.
  defp ended_order(%{"status" => "unpaid"} = subscription),
    do: {1, timestamp(subscription["created"])}

  defp ended_order(subscription) do
    {0,
     timestamp(subscription["ended_at"] || subscription["canceled_at"] || subscription["created"])}
  end

  defp timestamp(value) when is_integer(value), do: value
  defp timestamp(_value), do: 0

  defp classify(nil), do: :unknown
  defp classify(%{"status" => "unpaid"}), do: :payment_failed

  defp classify(%{"status" => "canceled"} = subscription) do
    details = subscription["cancellation_details"] || %{}

    case details["reason"] do
      "payment_failed" ->
        :payment_failed

      "payment_disputed" ->
        :cancelled

      "cancellation_requested" ->
        if details["comment"] == @unpaid_write_off_comment, do: :payment_failed, else: :cancelled

      _other ->
        :unknown
    end
  end
end
