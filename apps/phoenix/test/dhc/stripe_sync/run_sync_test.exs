defmodule Dhc.StripeSync.RunSyncTest do
  use Dhc.DataCase, async: false
  use Oban.Testing, repo: Dhc.Repo

  alias Dhc.MemberFixtures
  alias Dhc.StripeHTTPStub
  alias Dhc.StripeSync
  alias Dhc.StripeSync.Worker
  alias Dhc.UserProfiles.UserProfile

  @moduletag :capture_log

  test "a run with nobody to sync succeeds" do
    Repo.update_all(UserProfile, set: [customer_id: nil])

    assert {:ok, :no_targets} = StripeSync.run_sync()
    assert :ok = perform_job(Worker, %{})
  end

  test "a Stripe failure is returned, so the job retries" do
    member = MemberFixtures.member_fixture()
    StripeHTTPStub.stub("GET", "/v1/prices", &StripeHTTPStub.stripe_error(&1, 400))

    assert {:error, _reason} = StripeSync.run_sync([member.customer_id])
    assert {:error, _reason} = perform_job(Worker, %{"customer_ids" => [member.customer_id]})
  end

  test "a job naming one customer asks Stripe for that customer only" do
    member = MemberFixtures.member_fixture(is_active: false)
    test_pid = self()
    stub_prices()

    StripeHTTPStub.stub("GET", "/v1/subscriptions", fn conn ->
      query = StripeHTTPStub.query(conn)
      send(test_pid, {:listed, query["customer"]})
      StripeHTTPStub.json(conn, list([subscription(member.customer_id, query["price"])]))
    end)

    assert :ok = perform_job(Worker, %{"customer_ids" => [member.customer_id]})

    customer_id = member.customer_id
    assert_received {:listed, ^customer_id}
    assert_received {:listed, ^customer_id}
    refute_received {:listed, _any}
    assert Repo.get!(UserProfile, member.profile_id).is_active
  end

  test "a bulk run scans each price once rather than once per customer" do
    members = for _ <- 1..3, do: MemberFixtures.member_fixture(is_active: false)
    test_pid = self()
    stub_prices()

    StripeHTTPStub.stub("GET", "/v1/subscriptions", fn conn ->
      query = StripeHTTPStub.query(conn)
      send(test_pid, {:listed, query["customer"]})

      StripeHTTPStub.json(
        conn,
        list(for m <- members, do: subscription(m.customer_id, query["price"]))
      )
    end)

    assert {:ok, %{active: 3}} = StripeSync.run_sync(Enum.map(members, & &1.customer_id))
    assert_received {:listed, nil}
    assert_received {:listed, nil}
    refute_received {:listed, _any}
  end

  defp stub_prices do
    StripeHTTPStub.stub("GET", "/v1/prices", fn conn ->
      StripeHTTPStub.json(
        conn,
        list([%{"id" => "price_monthly"}, %{"id" => "price_annual"}])
      )
    end)
  end

  defp list(data), do: %{"object" => "list", "data" => data, "has_more" => false}

  defp subscription(customer_id, price_id) do
    %{
      "id" => "sub_#{System.unique_integer([:positive])}",
      "customer" => customer_id,
      "status" => "active",
      "created" => 1_700_000_000,
      "start_date" => 1_700_000_000,
      "pause_collection" => nil,
      "items" => %{"data" => [%{"price" => %{"id" => price_id}}]},
      "latest_invoice" => %{"status_transitions" => %{"paid_at" => 1_710_000_000}}
    }
  end
end
