defmodule Dhc.Membership.InactivityReasonTest do
  use ExUnit.Case, async: true

  alias Dhc.Membership.InactivityReason

  @monthly "price_monthly"
  @annual "price_annual"

  describe "derive/2 for one subscription" do
    test "a requested cancellation is cancelled" do
      assert :cancelled = derive([canceled(@monthly, "cancellation_requested", 100)])
    end

    test "a disputed payment is cancelled" do
      assert :cancelled = derive([canceled(@monthly, "payment_disputed", 100)])
    end

    test "a cancellation after failed payment is payment_failed" do
      assert :payment_failed = derive([canceled(@monthly, "payment_failed", 100)])
    end

    test "an unpaid subscription is payment_failed" do
      assert :payment_failed = derive([sub(@monthly, "unpaid", created: 100)])
    end

    test "a cancellation without a reason is unknown" do
      assert :unknown = derive([canceled(@monthly, nil, 100)])
      assert :unknown = derive([sub(@monthly, "canceled", ended_at: 100)])
    end

    test "an unrecognised reason is unknown" do
      assert :unknown = derive([canceled(@monthly, "canceled_by_retention_policy", 100)])
    end

    test "the reactivation's write-off of an unpaid subscription stays payment_failed" do
      written_off =
        canceled(@monthly, "cancellation_requested", 100,
          comment: InactivityReason.unpaid_write_off_comment()
        )

      assert :payment_failed = derive([written_off])
    end
  end

  describe "derive/2 with no usable history" do
    test "no subscriptions at all is unknown" do
      assert :unknown = InactivityReason.derive(nil, [@monthly, @annual])
      assert :unknown = InactivityReason.derive([], [@monthly, @annual])
    end

    test "incomplete_expired subscriptions are ignored" do
      assert :unknown = derive([sub(@monthly, "incomplete_expired", ended_at: 200)])

      assert :payment_failed =
               derive([
                 canceled(@monthly, "payment_failed", 100),
                 sub(@monthly, "incomplete_expired", ended_at: 200)
               ])
    end
  end

  describe "derive/2 across several subscriptions" do
    test "takes the most recently ended subscription of a price" do
      rejoined_and_failed = [
        canceled(@monthly, "cancellation_requested", 100),
        canceled(@monthly, "payment_failed", 300)
      ]

      assert :payment_failed = derive(rejoined_and_failed)

      failed_then_cancelled = [
        canceled(@monthly, "payment_failed", 100),
        canceled(@monthly, "cancellation_requested", 300)
      ]

      assert :cancelled = derive(failed_then_cancelled)
    end

    test "an unpaid subscription has not ended, so it is the most recent" do
      assert :payment_failed =
               derive([
                 sub(@monthly, "unpaid", created: 50),
                 canceled(@monthly, "cancellation_requested", 100)
               ])
    end

    test "falls back to canceled_at when ended_at is missing" do
      assert :cancelled =
               derive([
                 canceled(@monthly, "payment_failed", 100),
                 sub(@monthly, "canceled",
                   canceled_at: 300,
                   reason: "cancellation_requested"
                 )
               ])
    end

    test "cancelled wins across prices" do
      assert :cancelled =
               derive([
                 canceled(@monthly, "payment_failed", 300),
                 canceled(@annual, "cancellation_requested", 100)
               ])
    end

    test "payment_failed beats unknown across prices" do
      assert :payment_failed =
               derive([
                 canceled(@monthly, "payment_failed", 300),
                 canceled(@annual, nil, 100)
               ])
    end

    test "only uncovered prices count" do
      # The monthly was cancelled years ago and replaced by a still-paid
      # one; the annual's failure is why the Member is inactive.
      subscriptions = [
        canceled(@monthly, "cancellation_requested", 100),
        sub(@monthly, "active", created: 200),
        canceled(@annual, "payment_failed", 300)
      ]

      assert :payment_failed = InactivityReason.derive(subscriptions, [@annual])
    end

    test "a cancelled monthly with the annual still paid is cancelled" do
      subscriptions = [
        canceled(@monthly, "cancellation_requested", 300),
        sub(@annual, "active", created: 100)
      ]

      assert :cancelled = InactivityReason.derive(subscriptions, [@monthly])
    end
  end

  defp derive(subscriptions), do: InactivityReason.derive(subscriptions, [@monthly, @annual])

  defp canceled(price_id, reason, ended_at, opts \\ []) do
    sub(price_id, "canceled",
      ended_at: ended_at,
      reason: reason,
      comment: Keyword.get(opts, :comment)
    )
  end

  defp sub(price_id, status, opts) do
    %{
      "id" => "sub_#{System.unique_integer([:positive])}",
      "status" => status,
      "created" => Keyword.get(opts, :created, 1),
      "ended_at" => Keyword.get(opts, :ended_at),
      "canceled_at" => Keyword.get(opts, :canceled_at),
      "cancellation_details" => %{
        "reason" => Keyword.get(opts, :reason),
        "comment" => Keyword.get(opts, :comment),
        "feedback" => nil
      },
      "items" => %{"data" => [%{"price" => %{"id" => price_id}}]}
    }
  end
end
