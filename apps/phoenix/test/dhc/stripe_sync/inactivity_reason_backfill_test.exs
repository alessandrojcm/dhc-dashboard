defmodule Dhc.StripeSync.InactivityReasonBackfillTest do
  @moduledoc """
  The Inactivity Reason backfill is one run of the sync over every inactive
  Member's customer: active Members are not touched, and each inactive
  Member's reason comes from their full Stripe subscription history.
  """

  use Dhc.DataCase, async: true

  alias Dhc.Repo
  alias Dhc.StripeHTTPStub
  alias Dhc.StripeSync
  alias Dhc.UserProfiles.UserProfile

  @price_id "price_membership_backfill"

  setup do
    :ok = Dhc.StripeSync.Repository.upsert_price_id_cache(@price_id)
    :ok
  end

  test "classifies every inactive Member and leaves active ones out of the run" do
    cancelled =
      Dhc.MemberFixtures.member_fixture(customer_id: "cus_backfill_cancelled", is_active: false)

    failed =
      Dhc.MemberFixtures.member_fixture(customer_id: "cus_backfill_failed", is_active: false)

    _active =
      Dhc.MemberFixtures.member_fixture(customer_id: "cus_backfill_active", is_active: true)

    StripeHTTPStub.expect("GET", "/v1/subscriptions", fn conn ->
      StripeHTTPStub.json(conn, %{
        "object" => "list",
        "data" => [
          canceled("cus_backfill_cancelled", "cancellation_requested"),
          canceled("cus_backfill_failed", "payment_failed"),
          %{
            "id" => "sub_active",
            "customer" => "cus_backfill_active",
            "status" => "active",
            "items" => %{"data" => [%{"price" => %{"id" => @price_id}}]}
          }
        ],
        "has_more" => false
      })
    end)

    assert {:ok, summary} = StripeSync.backfill_inactivity_reasons()
    assert summary.target_customers == 2
    assert summary.inactive == 2

    assert Repo.get!(UserProfile, cancelled.profile_id).inactivity_reason == :cancelled
    assert Repo.get!(UserProfile, failed.profile_id).inactivity_reason == :payment_failed
  end

  test "does nothing when no Member is inactive" do
    Dhc.MemberFixtures.member_fixture(is_active: true)

    assert {:ok, :no_targets} = StripeSync.backfill_inactivity_reasons()
  end

  defp canceled(customer_id, reason) do
    %{
      "id" => "sub_#{customer_id}",
      "customer" => customer_id,
      "status" => "canceled",
      "ended_at" => 1_720_000_000,
      "cancellation_details" => %{"reason" => reason},
      "items" => %{"data" => [%{"price" => %{"id" => @price_id}}]}
    }
  end
end
