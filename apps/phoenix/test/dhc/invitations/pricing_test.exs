defmodule Dhc.Invitations.PricingTest do
  use ExUnit.Case, async: true

  alias Dhc.Invitations.Pricing
  alias Dhc.Invitations.StripePayment
  alias Dhc.Stripe.LookupKeys
  alias Dhc.StripeHTTPStub

  describe "billing anchors (ALE-423)" do
    # The subscription sends a config Stripe resolves at creation; the preview
    # must send the anchor that config resolves to at the same instant, and the
    # dates the person is shown must be that anchor's date.
    for {label, now} <- [
          {"31 December", ~U[2026-12-31 22:15:09Z]},
          {"3 January", ~U[2027-01-03 08:00:00Z]},
          {"7 January itself", ~U[2027-01-07 12:00:00Z]},
          {"mid-year", ~U[2026-07-15 17:45:30Z]}
        ] do
      @now now
      test "the preview anchors where subscription creation will, on #{label}" do
        configs = subscription_anchor_configs()
        {pricing, previews} = preview_anchors(@now)

        for kind <- [:monthly, :annual] do
          expected = stripe_resolves(Map.fetch!(configs, kind), @now)

          assert previews[{kind, "billing_cycle_anchor"}] == DateTime.to_unix(expected),
                 "#{kind} initial preview anchor differs from the subscription's"

          assert previews[{kind, "start_date"}] == DateTime.to_unix(expected),
                 "#{kind} recurring preview anchor differs from the subscription's"
        end

        assert pricing.monthlyBillingStart ==
                 Date.to_iso8601(DateTime.to_date(stripe_resolves(configs.monthly, @now)))

        assert pricing.annualBillingStart ==
                 Date.to_iso8601(DateTime.to_date(stripe_resolves(configs.annual, @now)))
      end
    end

    test "the complimentary preview carries the same billing start dates" do
      assert %{monthlyBillingStart: "2027-02-01", annualBillingStart: "2027-01-07"} =
               Pricing.complimentary_preview(~U[2027-01-03 08:00:00Z])
    end
  end

  test "a missing backend-applied tier coupon degrades to tier_coupon_not_configured" do
    # Regression for the 2026-08-24 coach-invitation incident: STRIPE_COACH_COUPON_ID
    # pointed at a coupon name instead of its live coupon ID, so retrieval 404'd,
    # the failure was treated as a provider error, and cleanup retries stormed Stripe.
    stub_membership_prices()

    StripeHTTPStub.expect("GET", "/v1/coupons/DHC_COACH_TIER", fn conn ->
      StripeHTTPStub.stripe_error(conn, 404, %{
        "code" => "resource_missing",
        "message" => "No such coupon: 'DHC_COACH_TIER'",
        "param" => "coupon"
      })
    end)

    assert {:error, :tier_coupon_not_configured} =
             Pricing.membership_payment_plan({:coupon, "DHC_COACH_TIER", [:monthly, :annual]})
  end

  test "other Stripe failures from tier coupon retrieval pass through unchanged" do
    stub_membership_prices()

    StripeHTTPStub.expect("GET", "/v1/coupons/DHC_STUDENT_TIER", fn conn ->
      StripeHTTPStub.json(conn, 500, %{"error" => %{"type" => "api_error"}})
    end)

    assert {:error, {:stripe, {:stripe_api, 500, %{"error" => %{"type" => "api_error"}}}}} =
             Pricing.membership_payment_plan({:coupon, "DHC_STUDENT_TIER", [:monthly]})
  end

  describe "promotion codes" do
    @now ~U[2026-07-15 12:00:00Z]

    test "a one-off percentage is taken off the first payment only" do
      stub_promotion("WELCOME", %{"duration" => "once", "percent_off" => 25})
      stub_previews(fn params -> refute Map.has_key?(params, "discounts[0][promotion_code]") end)

      assert {:ok, pricing} = Pricing.preview_membership("WELCOME", @now)
      # 1000 monthly + 1000 annual, less 25%.
      assert pricing.proratedPrice.amount == 1500
      assert pricing.monthlyFee.amount == 1000
      assert pricing.discountPercentage == 25
      assert pricing.coupon == "WELCOME"
      refute Map.has_key?(pricing, :discountedMonthlyFee)
    end

    test "a one-off percentage for other products leaves the price alone" do
      stub_promotion("OTHER", %{
        "duration" => "once",
        "percent_off" => 25,
        "applies_to" => %{"products" => ["prod_other"]}
      })

      stub_previews(fn _params -> :ok end)
      assert {:ok, %{proratedPrice: %{amount: 2000}}} = Pricing.preview_membership("OTHER", @now)
    end

    test "a lasting discount is sent to Stripe and shown on the recurring fees" do
      stub_promotion("FOREVER", %{"duration" => "forever", "percent_off" => 20})

      stub_previews(
        fn params -> assert params["discounts[0][promotion_code]"] == "promo_FOREVER" end,
        %{
          "amount_due" => 800,
          "subtotal" => 1000,
          "total_discount_amounts" => [%{"amount" => 200}]
        }
      )

      assert {:ok, pricing} = Pricing.preview_membership("FOREVER", @now)
      assert pricing.proratedPrice.amount == 1600
      assert pricing.discountPercentage == 20
      assert pricing.discountedMonthlyFee.amount == 800
      assert pricing.discountedAnnualFee.amount == 800
    end

    test "the migration code costs nothing now and is complimentary to buy" do
      stub_promotion("DHCDASHBOARD", nil)
      stub_previews(fn params -> refute Map.has_key?(params, "discounts[0][promotion_code]") end)

      assert {:ok, %{proratedPrice: %{amount: 0}, discountPercentage: 100}} =
               Pricing.preview_membership("DHCDASHBOARD", @now)

      assert {:ok, %{migration?: true, requirement: :complimentary}} =
               Pricing.membership_payment_plan("DHCDASHBOARD")
    end

    test "unknown codes and fixed amounts off forever are refused" do
      stub_membership_prices()

      StripeHTTPStub.stub(
        "GET",
        "/v1/promotion_codes",
        &StripeHTTPStub.json(&1, %{"object" => "list", "data" => []})
      )

      assert {:error, :invalid_promotion_code} = Pricing.preview_membership("NOPE", @now)

      stub_promotion("FIXED", %{"duration" => "forever", "amount_off" => 500})
      assert {:error, :forever_amount_coupon} = Pricing.preview_membership("FIXED", @now)
    end
  end

  defp stub_promotion(code, coupon) do
    stub_membership_prices()

    StripeHTTPStub.stub("GET", "/v1/promotion_codes", fn conn ->
      assert StripeHTTPStub.query(conn)["code"] == code

      StripeHTTPStub.json(conn, %{
        "object" => "list",
        "data" => [%{"id" => "promo_#{code}", "promotion" => %{"coupon" => "coupon_#{code}"}}]
      })
    end)

    if coupon,
      do:
        StripeHTTPStub.stub(
          "GET",
          "/v1/coupons/coupon_#{code}",
          &StripeHTTPStub.json(&1, coupon)
        )
  end

  defp stub_previews(check, invoice \\ %{"amount_due" => 1000, "subtotal" => 1000}) do
    StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
      check.(StripeHTTPStub.form(conn))
      StripeHTTPStub.json(conn, invoice)
    end)
  end

  defp stub_membership_prices do
    # The monthly and annual membership prices are resolved by lookup key
    # before any tier coupon is retrieved.
    StripeHTTPStub.stub("GET", "/v1/prices", fn conn ->
      StripeHTTPStub.json(conn, %{
        "object" => "list",
        "has_more" => false,
        "data" => [
          %{
            "id" => "price_#{StripeHTTPStub.query(conn)["lookup_keys[]"]}",
            "product" => "prod_membership"
          }
        ]
      })
    end)
  end

  # Captures the billing_cycle_anchor_config fields subscription creation sends.
  defp subscription_anchor_configs do
    test_process = self()

    StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
      params = StripeHTTPStub.form(conn)
      kind = params["metadata[acceptance_kind]"]

      config =
        for {"billing_cycle_anchor_config[" <> key, value} <- params,
            into: %{},
            do: {String.trim_trailing(key, "]"), String.to_integer(value)}

      send(test_process, {:anchor_config, String.to_existing_atom(kind), config})

      StripeHTTPStub.json(conn, %{
        "id" => "sub_#{kind}",
        "latest_invoice" => %{
          "id" => "in_#{kind}",
          "status" => "paid",
          "payments" => %{"data" => []}
        }
      })
    end)

    assert :ok =
             StripePayment.complete(%{
               customer_id: "cus_member",
               payment_method_id: "pm_sepa",
               attempt_id: "attempt-anchors",
               payment_plan: %{
                 monthly_price_id: "price_monthly",
                 annual_price_id: "price_annual",
                 coupon_id: nil,
                 migration?: false,
                 promotion_code_id: nil,
                 requirement: :paid
               }
             })

    assert_received {:anchor_config, :monthly, monthly}
    assert_received {:anchor_config, :annual, annual}
    %{monthly: monthly, annual: annual}
  end

  # Stripe's resolution of billing_cycle_anchor_config, written independently of
  # the code under test: the first later day matching the config, at the
  # creation instant's UTC time-of-day.
  defp stripe_resolves(config, now) do
    time = %{DateTime.to_time(now) | microsecond: {0, 0}}

    now
    |> DateTime.to_date()
    |> Date.add(1)
    |> Stream.iterate(&Date.add(&1, 1))
    |> Enum.find(fn date ->
      date.day == Map.fetch!(config, "day_of_month") and
        date.month == Map.get(config, "month", date.month)
    end)
    |> DateTime.new!(time, "Etc/UTC")
  end

  defp preview_anchors(now) do
    assert {:ok, pricing} = preview_at(now)
    {pricing, collect_preview_anchors(%{})}
  end

  defp collect_preview_anchors(acc) do
    receive do
      {:preview_anchor, kind, key, unix} ->
        collect_preview_anchors(Map.put(acc, {kind, key}, unix))
    after
      0 -> acc
    end
  end

  defp preview_at(now) do
    test_process = self()
    stub_membership_prices()
    monthly_price = "price_#{LookupKeys.monthly()}"

    StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
      params = StripeHTTPStub.form(conn)

      kind =
        if params["subscription_details[items][0][price]"] == monthly_price,
          do: :monthly,
          else: :annual

      for key <- ["billing_cycle_anchor", "start_date"],
          value = params["subscription_details[#{key}]"],
          do: send(test_process, {:preview_anchor, kind, key, String.to_integer(value)})

      StripeHTTPStub.json(conn, %{"amount_due" => 1000, "subtotal" => 1000})
    end)

    Pricing.preview_membership(nil, now)
  end
end
