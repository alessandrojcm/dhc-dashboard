defmodule Dhc.Invitations.StripePaymentTest do
  use ExUnit.Case, async: true

  alias Dhc.Invitations.StripePayment
  alias Dhc.StripeHTTPStub

  test "reuses the customer identified by acceptance-attempt metadata" do
    StripeHTTPStub.expect("GET", "/v1/customers", fn conn ->
      assert StripeHTTPStub.query(conn)["email"] == "member@example.com"
      assert StripeHTTPStub.query(conn)["limit"] == "100"

      stripe_json(conn, %{
        "object" => "list",
        "has_more" => false,
        "data" => [
          %{
            "id" => "cus_same_email",
            "metadata" => %{"acceptance_attempt_id" => "another-attempt"}
          },
          %{
            "id" => "cus_recovered",
            "metadata" => %{"acceptance_attempt_id" => "attempt-123"}
          }
        ]
      })
    end)

    assert {:ok, "cus_recovered"} =
             StripePayment.create_customer(
               "member@example.com",
               "Member Name",
               "inviter-123",
               "attempt-123"
             )
  end

  test "creates a customer with stable attempt metadata when no match exists" do
    StripeHTTPStub.expect("GET", "/v1/customers", fn conn ->
      stripe_json(conn, %{"object" => "list", "has_more" => false, "data" => []})
    end)

    StripeHTTPStub.expect("POST", "/v1/customers", fn conn ->
      params = StripeHTTPStub.form(conn)

      assert params["email"] == "member@example.com"
      assert params["name"] == "Member Name"
      assert params["metadata[invited_by]"] == "inviter-123"
      assert params["metadata[acceptance_attempt_id]"] == "attempt-123"

      assert ["invitation-accept:attempt-123:customer"] =
               Plug.Conn.get_req_header(conn, "idempotency-key")

      stripe_json(conn, %{"id" => "cus_created"})
    end)

    assert {:ok, "cus_created"} =
             StripePayment.create_customer(
               "member@example.com",
               "Member Name",
               "inviter-123",
               "attempt-123"
             )
  end

  test "continues creating subscriptions when the monthly SEPA payment is processing" do
    test_process = self()

    StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
      params = StripeHTTPStub.form(conn)

      case params["metadata[acceptance_kind]"] do
        "monthly" ->
          send(test_process, {:subscription_created, :monthly})

          stripe_json(conn, %{
            "id" => "sub_monthly",
            "latest_invoice" => %{
              "id" => "in_monthly",
              "status" => "open",
              "payments" => %{
                "data" => [%{"payment" => %{"payment_intent" => "pi_monthly"}}]
              }
            }
          })

        "annual" ->
          send(test_process, {:subscription_created, :annual})

          stripe_json(conn, %{
            "id" => "sub_annual",
            "latest_invoice" => %{
              "id" => "in_annual",
              "status" => "paid",
              "payments" => %{"data" => []}
            }
          })
      end
    end)

    StripeHTTPStub.expect("GET", "/v1/payment_intents/pi_monthly", fn conn ->
      stripe_json(conn, %{"id" => "pi_monthly", "status" => "processing"})
    end)

    plan = %{
      monthly_price_id: "price_monthly",
      annual_price_id: "price_annual",
      coupon_id: nil,
      migration?: false,
      promotion_code_id: nil,
      requirement: :paid
    }

    assert {:pending, %{"payment_intent_status" => "processing"}} =
             StripePayment.complete(%{
               customer_id: "cus_member",
               payment_method_id: "pm_sepa",
               attempt_id: "attempt-123",
               payment_plan: plan
             })

    assert_received {:subscription_created, :monthly}
    assert_received {:subscription_created, :annual}
  end

  test "applies a private coupon ID directly to complimentary tier subscriptions" do
    test_process = self()

    StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
      params = StripeHTTPStub.form(conn)

      send(test_process, {
        :tier_subscription_created,
        params["metadata[acceptance_kind]"],
        params["discounts[0][coupon]"],
        params["discounts[0][promotion_code]"]
      })

      stripe_json(conn, %{
        "id" => "sub_#{params["metadata[acceptance_kind]"]}",
        "latest_invoice" => %{
          "id" => "in_#{params["metadata[acceptance_kind]"]}",
          "status" => "paid",
          "amount_due" => 0,
          "payments" => %{"data" => []}
        }
      })
    end)

    plan = %{
      monthly_price_id: "price_monthly",
      annual_price_id: "price_annual",
      coupon_id: "DHC_COACH_TIER",
      migration?: false,
      promotion_code_id: nil,
      requirement: :complimentary,
      discount_targets: [:monthly, :annual]
    }

    assert :ok =
             StripePayment.complete(%{
               complimentary: true,
               customer_id: "cus_coach",
               attempt_id: "attempt-coach",
               payment_plan: plan
             })

    assert_received {:tier_subscription_created, "monthly", "DHC_COACH_TIER", nil}
    assert_received {:tier_subscription_created, "annual", "DHC_COACH_TIER", nil}
  end

  test "skips subscription discovery when cleanup state has no Stripe customer" do
    # No Stripe route is registered, so any Stripe call would raise; a passing
    # assertion proves discovery was skipped for attempts that never created a
    # customer.

    assert :ok = StripePayment.cancel_membership(%{"customer_id" => nil, "other" => "ignored"})
    assert :ok = StripePayment.cancel_membership(%{"customer_id" => ""})
  end

  test "still cancels known subscriptions when cleanup state has no Stripe customer" do
    test_process = self()

    StripeHTTPStub.expect("DELETE", "/v1/subscriptions/sub_monthly", fn conn ->
      send(test_process, :subscription_cancelled)
      stripe_json(conn, %{"id" => "sub_monthly", "status" => "canceled"})
    end)

    assert :ok =
             StripePayment.cancel_membership(%{
               "customer_id" => nil,
               "monthly_subscription_id" => "sub_monthly"
             })

    assert_received :subscription_cancelled
  end

  describe "complete/1 from a confirmation token" do
    test "saves the method, then confirms both first invoices, reporting each step" do
      stub_nothing_recorded()

      StripeHTTPStub.expect("POST", "/v1/setup_intents", fn conn ->
        params = StripeHTTPStub.form(conn)
        assert params["confirmation_token"] == "ctoken_1"
        assert params["metadata[acceptance_attempt_id]"] == "attempt-1"
        stripe_json(conn, setup_intent())
      end)

      stub_subscriptions()
      stub_payment_intents(%{"pi_monthly" => "succeeded", "pi_annual" => "succeeded"})

      assert :ok = complete()

      assert_received {:progress, %{"setup_intent_id" => "seti_1", "payment_method_id" => "pm_1"}}
      assert_received {:progress, %{"monthly_subscription_id" => "sub_monthly"}}
      assert_received {:progress, %{"monthly_confirmed" => true}}
      assert_received {:progress, %{"annual_subscription_id" => "sub_annual"}}
      assert_received {:progress, %{"annual_confirmed" => true}}
      assert_received {:confirmed, "pi_monthly", "pm_1"}
      assert_received {:confirmed, "pi_annual", "pm_1"}
    end

    test "resumes from what Stripe already holds for the attempt, creating nothing again" do
      metadata = %{"acceptance_attempt_id" => "attempt-1"}

      StripeHTTPStub.expect("GET", "/v1/setup_intents", fn conn ->
        stripe_json(conn, list([Map.put(setup_intent(), "metadata", metadata)]))
      end)

      # No POST route is registered, so creating either subscription would raise.
      subscriptions =
        for kind <- ["monthly", "annual"] do
          kind
          |> paid_subscription()
          |> Map.put("metadata", Map.put(metadata, "acceptance_kind", kind))
        end

      StripeHTTPStub.expect("GET", "/v1/subscriptions", &stripe_json(&1, list(subscriptions)))

      for %{"id" => id} = subscription <- subscriptions,
          do:
            StripeHTTPStub.expect(
              "GET",
              "/v1/subscriptions/#{id}",
              &stripe_json(&1, subscription)
            )

      assert :ok = complete()
    end

    test "a processing monthly debit still buys the annual, and stays pending" do
      stub_nothing_recorded()
      StripeHTTPStub.expect("POST", "/v1/setup_intents", &stripe_json(&1, setup_intent()))
      stub_subscriptions()
      stub_payment_intents(%{"pi_monthly" => "processing", "pi_annual" => "succeeded"})

      assert {:pending, %{"payment_state" => "pending", "payment_intent_id" => "pi_monthly"}} =
               complete()

      assert_received {:progress, %{"annual_confirmed" => true}}
    end

    test "a refused monthly debit stops before the annual" do
      stub_nothing_recorded()
      StripeHTTPStub.expect("POST", "/v1/setup_intents", &stripe_json(&1, setup_intent()))
      stub_subscriptions()
      stub_payment_intents(%{"pi_monthly" => "canceled"})

      assert {:pending, %{"payment_state" => "terminal", "payment_intent_id" => "pi_monthly"}} =
               complete()

      refute_received {:progress, %{"annual_subscription_id" => _}}
    end

    test "a setup intent the bank refused creates no subscription" do
      stub_nothing_recorded()

      StripeHTTPStub.expect(
        "POST",
        "/v1/setup_intents",
        &stripe_json(&1, %{setup_intent() | "status" => "requires_payment_method"})
      )

      assert {:error, {:setup_intent_failed, "requires_payment_method"}} = complete()
    end

    test "losing the operation lease stops the next Stripe write" do
      stub_nothing_recorded()

      assert {:error, :stale_acceptance_operation} =
               complete(fence: fn -> {:error, :stale_acceptance_operation} end)
    end
  end

  defp complete(overrides \\ []) do
    test_pid = self()

    %{
      customer_id: "cus_1",
      confirmation_token: "ctoken_1",
      attempt_id: "attempt-1",
      progress: fn progress ->
        send(test_pid, {:progress, progress})
        :ok
      end,
      payment_plan: %{
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        coupon_id: nil,
        migration?: false,
        promotion_code_id: nil,
        requirement: :paid
      }
    }
    |> Map.merge(Map.new(overrides))
    |> StripePayment.complete()
  end

  defp stub_nothing_recorded do
    StripeHTTPStub.expect("GET", "/v1/setup_intents", &stripe_json(&1, list([])))
    StripeHTTPStub.expect("GET", "/v1/subscriptions", &stripe_json(&1, list([])))
  end

  defp stub_subscriptions do
    StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
      kind = StripeHTTPStub.form(conn)["metadata[acceptance_kind]"]

      stripe_json(conn, %{
        "id" => "sub_#{kind}",
        "latest_invoice" => %{
          "id" => "in_#{kind}",
          "status" => "open",
          "amount_due" => 1000,
          "payments" => %{"data" => [%{"payment" => %{"payment_intent" => "pi_#{kind}"}}]}
        }
      })
    end)
  end

  defp stub_payment_intents(outcomes) do
    test_pid = self()

    for {id, status} <- outcomes do
      StripeHTTPStub.expect(
        "GET",
        "/v1/payment_intents/#{id}",
        &stripe_json(&1, %{"id" => id, "status" => "requires_confirmation"})
      )

      StripeHTTPStub.expect("POST", "/v1/payment_intents/#{id}/confirm", fn conn ->
        send(test_pid, {:confirmed, id, StripeHTTPStub.form(conn)["payment_method"]})
        stripe_json(conn, %{"id" => id, "status" => status})
      end)
    end
  end

  defp paid_subscription(kind) do
    %{
      "id" => "sub_#{kind}",
      "latest_invoice" => %{
        "id" => "in_#{kind}",
        "status" => "paid",
        "payments" => %{"data" => []}
      }
    }
  end

  defp setup_intent, do: %{"id" => "seti_1", "status" => "succeeded", "payment_method" => "pm_1"}
  defp list(data), do: %{"object" => "list", "data" => data, "has_more" => false}

  defp stripe_json(conn, body), do: StripeHTTPStub.json(conn, body)
end
