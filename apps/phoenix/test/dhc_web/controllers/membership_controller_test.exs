defmodule DhcWeb.MembershipControllerTest do
  use DhcWeb.ConnCase, async: false

  import Ecto.Query

  # Only these roles may mint new membership charges (ALE-251 review
  # decision). Deliberately narrower than the members-admin read list —
  # coordinators without billing authority must be rejected.
  @membership_minting_roles ~w(admin president treasurer committee_coordinator)

  # Authenticated committee roles that must NOT mint charges.
  @non_minting_committee_roles ~w(sparring_coordinator workshop_coordinator beginners_coordinator quartermaster pr_manager volunteer_coordinator research_coordinator coach)

  alias Dhc.StripeHTTPStub
  alias DhcWeb.OpenApiVerifier

  setup do
    OpenApiVerifier.install(
      generate_sub: true,
      accept_any_role: true,
      role_email: "committee@example.com",
      tokens: %{
        # No roles: proves reactivation is committee-only — unlike pause/resume
        # there is no self-service fallback, because the command mints charges.
        "member-token" => %{email: "member@example.com", roles: []}
      }
    )
  end

  describe "reactivate authorization" do
    test "returns 403 for a caller without a committee role", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer member-token")
        |> post("/api/members/11111111-1111-1111-1111-111111111111/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => "Insufficient role"}} = json_response(conn, 403)
    end

    test "returns 401 without a session", %{conn: conn} do
      conn =
        post(conn, "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => "Unauthorized"}} = json_response(conn, 401)
    end

    test "returns 404 when the member does not exist", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/11111111-1111-1111-1111-111111111111/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => "Member not found"}} = json_response(conn, 404)
    end

    test "lets every membership-minting role past the pipeline", %{conn: conn} do
      Enum.each(@membership_minting_roles, fn role ->
        conn =
          conn
          |> put_req_header("authorization", "Bearer #{role}-token")
          |> post("/api/members/11111111-1111-1111-1111-111111111111/membership/reactivate", %{
            "startDate" => Date.to_iso8601(Date.utc_today())
          })

        # No member fixture → the request must reach the controller (404).
        # A pipeline rejection would surface as 403 instead.
        response = json_response(conn, 404)

        assert %{"errors" => %{"detail" => "Member not found"}} = response,
               "role #{role} should pass the minting pipeline"
      end)
    end

    test "returns 403 for committee roles without minting authority", %{conn: conn} do
      Enum.each(@non_minting_committee_roles, fn role ->
        conn =
          conn
          |> put_req_header("authorization", "Bearer #{role}-token")
          |> post("/api/members/11111111-1111-1111-1111-111111111111/membership/reactivate", %{
            "startDate" => Date.to_iso8601(Date.utc_today())
          })

        assert %{"errors" => %{"detail" => "Insufficient role"}} = json_response(conn, 403),
               "role #{role} must not mint membership charges"
      end)
    end
  end

  describe "reactivate membership-state guards" do
    test "returns 409 when the member already has an active membership", %{conn: conn} do
      member = insert_member(is_active: true, customer_id: "cus_active")

      expect_subscription_list("cus_active", [
        active_membership_subscription("standard_membership_fee", "sub_monthly"),
        active_membership_subscription("annual_membership_fee_revised", "sub_annual")
      ])

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => detail}} = json_response(conn, 409)
      assert detail =~ "active"
    end

    test "returns 409 when the member has a paused membership", %{conn: conn} do
      member =
        insert_member(
          is_active: true,
          customer_id: "cus_paused",
          subscription_paused_until: DateTime.utc_now() |> DateTime.add(30, :day)
        )

      expect_subscription_list("cus_paused", [paused_membership_subscription()])

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => detail}} = json_response(conn, 409)
      assert detail =~ "paused"
    end

    test "returns 409 based on Stripe coverage even when the local flag lags", %{conn: conn} do
      # is_active is a sync projection (ADR-0008): an inactive-flagged member
      # whose Stripe customer still holds a live subscription must not be
      # reactivated into a second set of subscriptions.
      member = insert_member(is_active: false, customer_id: "cus_drift")

      expect_subscription_list("cus_drift", [
        active_membership_subscription("standard_membership_fee", "sub_monthly"),
        active_membership_subscription("annual_membership_fee_revised", "sub_annual")
      ])

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today())
        })

      assert %{"errors" => %{"detail" => _}} = json_response(conn, 409)
    end

    test "returns 409 while Stripe is still retrying a past_due subscription", %{conn: conn} do
      member = insert_member(is_active: true, customer_id: "cus_past_due")

      expect_subscription_list("cus_past_due", [
        membership_subscription("standard_membership_fee", "sub_monthly", "past_due"),
        active_membership_subscription("annual_membership_fee_revised", "sub_annual")
      ])

      conn = post_reactivate(conn, member.auth_user_id, Date.utc_today())

      assert %{"errors" => %{"detail" => detail}} = json_response(conn, 409)
      assert detail =~ "active"
    end
  end

  describe "reactivate leftover unpaid subscription" do
    test "writes it off once, then recreates it; a retry neither cancels nor creates twice",
         %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_unpaid")
      set_inactivity_reason("cus_unpaid", :payment_failed)
      start_date = Date.utc_today()
      test_pid = self()

      unpaid = membership_subscription("standard_membership_fee", "sub_unpaid", "unpaid")
      annual = active_membership_subscription("annual_membership_fee_revised", "sub_annual")

      written_off =
        unpaid
        |> Map.put("status", "canceled")
        |> Map.put("cancellation_details", %{
          "reason" => "cancellation_requested",
          "comment" => Dhc.Membership.InactivityReason.unpaid_write_off_comment()
        })

      # The first attempt lists the unpaid subscription; the retry lists it
      # as written off. Stripe replays the retried create under its key.
      StripeHTTPStub.expect("GET", "/v1/subscriptions", 2, fn conn ->
        data = if Process.get(:listed), do: [written_off, annual], else: [unpaid, annual]

        Process.put(:listed, true)
        stripe_json(conn, %{"object" => "list", "data" => data, "has_more" => false})
      end)

      StripeHTTPStub.stub("GET", "/v1/customers/cus_unpaid/payment_methods", fn conn ->
        stripe_json(conn, %{"object" => "list", "data" => [%{"id" => "pm_sepa_saved"}]})
      end)

      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.expect("DELETE", "/v1/subscriptions/sub_unpaid", fn conn ->
        send(test_pid, :cancelled)
        stripe_json(conn, Map.delete(written_off, "items"))
      end)

      StripeHTTPStub.stub("GET", "/v1/invoices", fn conn ->
        open = if Process.get(:marked), do: [], else: [%{"id" => "in_unpaid", "status" => "open"}]
        stripe_json(conn, %{"object" => "list", "data" => open})
      end)

      StripeHTTPStub.expect("POST", "/v1/invoices/in_unpaid/mark_uncollectible", fn conn ->
        Process.put(:marked, true)
        stripe_json(conn, %{"id" => "in_unpaid", "status" => "uncollectible"})
      end)

      StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
        send(test_pid, {:created, StripeHTTPStub.header(conn, "idempotency-key")})
        stripe_json(conn, incomplete_subscription_json("sub_new"))
      end)

      StripeHTTPStub.stub("POST", "/v1/payment_intents/pi_sub_new/confirm", fn conn ->
        stripe_json(conn, %{"id" => "pi_sub_new", "status" => "succeeded"})
      end)

      conn = post_reactivate(conn, member.auth_user_id, start_date)
      assert %{"data" => %{"monthlySubscriptionId" => "sub_new"}} = json_response(conn, 200)
      assert_received :cancelled
      assert_received {:created, first_key}

      assert_member_active("cus_unpaid")
      assert inactivity_reason("cus_unpaid") == nil

      retry =
        build_conn()
        |> post_reactivate(member.auth_user_id, start_date)

      assert %{"data" => %{"monthlySubscriptionId" => "sub_new"}} = json_response(retry, 200)
      refute_received :cancelled
      assert_received {:created, ^first_key}
    end
  end

  describe "reactivate startDate validation" do
    test "returns 422 for a non-date startDate", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_bad_date")

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => "not-a-date"
        })

      assert %{"errors" => %{"detail" => "Invalid membership reactivation payload"}} =
               json_response(conn, 422)
    end

    test "returns 422 for a past startDate", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_past_date")

      past = Date.utc_today() |> Date.add(-1) |> Date.to_iso8601()

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => past
        })

      assert %{"errors" => %{"detail" => "Invalid membership reactivation payload"}} =
               json_response(conn, 422)
    end

    test "returns 422 when startDate is missing", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_missing_date")

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{})

      assert %{"errors" => %{"detail" => "Invalid membership reactivation payload"}} =
               json_response(conn, 422)
    end
  end

  describe "reactivate without a saved payment method" do
    test "returns 409 with the no_saved_payment_method code", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_no_pm")

      expect_subscription_list("cus_no_pm", [])

      StripeHTTPStub.expect("GET", "/v1/customers/cus_no_pm/payment_methods", fn conn ->
        assert conn.query_params["type"] == "sepa_debit"

        stripe_json(conn, %{"object" => "list", "data" => [], "has_more" => false})
      end)

      conn = post_reactivate(conn, member.auth_user_id, Date.utc_today())

      assert json_response(conn, 409) == %{
               "errors" => %{
                 "detail" =>
                   "Member has no usable saved SEPA payment method; use the billing portal as fallback",
                 "code" => "no_saved_payment_method"
               }
             }
    end
  end

  describe "reactivate happy path" do
    test "creates only the lapsed subscription when the other membership subscription is active",
         %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_partial_lapse")
      start_date = Date.utc_today()

      expect_subscription_list("cus_partial_lapse", [
        active_membership_subscription("standard_membership_fee", "sub_monthly_active"),
        lapsed_membership_subscription("annual_membership_fee_revised", "sub_annual_lapsed")
      ])

      expect_saved_sepa_method("cus_partial_lapse", "pm_sepa_saved")
      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.expect("POST", "/v1/subscriptions", fn conn ->
        params = StripeHTTPStub.form(conn)

        assert params["items[0][price]"] == "price_annual"
        assert params["metadata[kind]"] == "annual"
        refute Map.has_key?(params, "billing_cycle_anchor")

        stripe_json(conn, incomplete_subscription_json("sub_annual_reactivated"))
      end)

      StripeHTTPStub.expect(
        "POST",
        "/v1/payment_intents/pi_sub_annual_reactivated/confirm",
        fn conn ->
          stripe_json(conn, %{
            "id" => "pi_sub_annual_reactivated",
            "status" => "succeeded"
          })
        end
      )

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "paymentState" => "succeeded",
                 "monthlySubscriptionId" => "sub_monthly_active",
                 "annualSubscriptionId" => "sub_annual_reactivated"
               }
             } = json_response(conn, 200)

      assert_member_active("cus_partial_lapse")
    end

    test "reuses an active annual subscription when the monthly subscription has lapsed", %{
      conn: conn
    } do
      member = insert_member(is_active: false, customer_id: "cus_monthly_lapse")
      start_date = Date.utc_today()

      expect_subscription_list("cus_monthly_lapse", [
        lapsed_membership_subscription("standard_membership_fee", "sub_monthly_lapsed"),
        active_membership_subscription("annual_membership_fee_revised", "sub_annual_active")
      ])

      expect_saved_sepa_method("cus_monthly_lapse", "pm_sepa_saved")
      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.expect("POST", "/v1/subscriptions", fn conn ->
        params = StripeHTTPStub.form(conn)

        assert params["items[0][price]"] == "price_monthly"
        assert params["metadata[kind]"] == "monthly"
        assert Map.has_key?(params, "billing_cycle_anchor")

        stripe_json(conn, incomplete_subscription_json("sub_monthly_reactivated"))
      end)

      StripeHTTPStub.expect(
        "POST",
        "/v1/payment_intents/pi_sub_monthly_reactivated/confirm",
        fn conn ->
          stripe_json(conn, %{
            "id" => "pi_sub_monthly_reactivated",
            "status" => "succeeded"
          })
        end
      )

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "paymentState" => "succeeded",
                 "monthlySubscriptionId" => "sub_monthly_reactivated",
                 "annualSubscriptionId" => "sub_annual_active"
               }
             } = json_response(conn, 200)
    end

    test "creates both subscriptions against the saved SEPA method and confirms off-session", %{
      conn: conn
    } do
      member = insert_member(is_active: false, customer_id: "cus_happy")
      start_date = Date.utc_today()

      expect_reactivation_choreography(%{
        customer_id: "cus_happy",
        payment_method_id: "pm_sepa_saved",
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        monthly_subscription_id: "sub_monthly",
        annual_subscription_id: "sub_annual",
        payment_intent_status: "succeeded"
      })

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "memberId" => returned_member_id,
                 "paymentState" => "succeeded",
                 "monthlySubscriptionId" => "sub_monthly",
                 "annualSubscriptionId" => "sub_annual"
               }
             } = json_response(conn, 200)

      assert returned_member_id == member.auth_user_id

      # Success restores dashboard access immediately (ALE-252): the daily
      # sync would eventually catch up, but the operator must see the member
      # as active right away.
      assert_member_active("cus_happy")
    end

    test "reactivates when a canceled subscription retains stale pause collection", %{conn: conn} do
      member =
        insert_member(
          is_active: false,
          customer_id: "cus_canceled_while_paused",
          subscription_paused_until: DateTime.utc_now() |> DateTime.add(30, :day)
        )

      start_date = Date.utc_today()

      expect_reactivation_choreography(%{
        customer_id: "cus_canceled_while_paused",
        payment_method_id: "pm_sepa_saved",
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        monthly_subscription_id: "sub_monthly_reactivated",
        annual_subscription_id: "sub_annual_reactivated",
        payment_intent_status: "succeeded",
        existing_subscriptions: [
          canceled_paused_membership_subscription(
            "standard_membership_fee",
            "sub_monthly_canceled"
          ),
          lapsed_membership_subscription(
            "annual_membership_fee_revised",
            "sub_annual_canceled"
          )
        ]
      })

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "paymentState" => "succeeded",
                 "monthlySubscriptionId" => "sub_monthly_reactivated",
                 "annualSubscriptionId" => "sub_annual_reactivated"
               }
             } = json_response(conn, 200)

      assert_member_active("cus_canceled_while_paused")
      assert_member_unpaused(member.auth_user_id)
    end

    test "confirms the first invoice WITHOUT mandate_data (mandate is reused)", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_nomandate")
      start_date = Date.utc_today() |> Date.add(7)

      expect_reactivation_choreography(%{
        customer_id: "cus_nomandate",
        payment_method_id: "pm_sepa_saved",
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        monthly_subscription_id: "sub_monthly",
        annual_subscription_id: "sub_annual",
        payment_intent_status: "succeeded",
        assert_confirm_body: fn body ->
          # The saved method is charged under the member's EXISTING mandate:
          # acceptance is recorded as offline (operator-initiated), never a
          # fresh online collection from the member.
          assert body == %{
                   "payment_method" => "pm_sepa_saved",
                   "mandate_data[customer_acceptance][type]" => "offline"
                 }
        end
      })

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{"data" => %{"paymentState" => "succeeded"}} = json_response(conn, 200)
    end
  end

  describe "reactivate after a partial failure" do
    # The monthly was bought, then the annual step failed. Whatever Stripe
    # would no longer replay has to be reused.
    test "reuses the monthly bought more than a day ago instead of buying another", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_stale_partial")
      start_date = Date.utc_today()
      test_pid = self()

      monthly =
        "standard_membership_fee"
        |> active_membership_subscription("sub_bought")
        |> owned_by_reactivation(start_date, DateTime.add(DateTime.utc_now(), -2, :day))

      expect_subscription_list("cus_stale_partial", [monthly])
      expect_saved_sepa_method("cus_stale_partial", "pm_saved")
      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
        send(test_pid, {:created, StripeHTTPStub.form(conn)["metadata[kind]"]})
        stripe_json(conn, incomplete_subscription_json("sub_new"))
      end)

      StripeHTTPStub.stub("POST", "/v1/payment_intents/pi_sub_new/confirm", fn conn ->
        stripe_json(conn, %{"id" => "pi_sub_new", "status" => "succeeded"})
      end)

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "monthlySubscriptionId" => "sub_bought",
                 "annualSubscriptionId" => "sub_new"
               }
             } = json_response(conn, 200)

      assert_received {:created, "annual"}
      refute_received {:created, "monthly"}
    end

    test "refuses once both subscriptions exist and Stripe would no longer replay them",
         %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_stale_complete")
      start_date = Date.utc_today()
      two_days_ago = DateTime.add(DateTime.utc_now(), -2, :day)

      expect_subscription_list(
        "cus_stale_complete",
        for {key, id} <- [
              {"standard_membership_fee", "sub_m"},
              {"annual_membership_fee_revised", "sub_a"}
            ] do
          key
          |> active_membership_subscription(id)
          |> owned_by_reactivation(start_date, two_days_ago)
        end
      )

      conn = post_reactivate(conn, member.auth_user_id, start_date)
      assert %{"errors" => %{"detail" => detail}} = json_response(conn, 409)
      assert detail =~ "active"
    end
  end

  describe "reactivate pending settlement" do
    test "surfaces async SEPA processing as a pending outcome", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_pending")
      start_date = Date.utc_today() |> Date.add(7)

      expect_reactivation_choreography(%{
        customer_id: "cus_pending",
        payment_method_id: "pm_sepa_saved",
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        monthly_subscription_id: "sub_monthly_pending",
        annual_subscription_id: "sub_annual_pending",
        payment_intent_status: "processing"
      })

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert %{
               "data" => %{
                 "paymentState" => "pending",
                 "monthlySubscriptionId" => "sub_monthly_pending",
                 "annualSubscriptionId" => "sub_annual_pending"
               }
             } = json_response(conn, 200)

      # Async SEPA settlement is still a healthy reactivation: subscriptions
      # exist and cover the member while the bank processes the debit.
      assert_member_active("cus_pending")
    end
  end

  describe "reactivate stripe failure" do
    test "returns 502 when subscription creation fails", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_fail")
      start_date = Date.utc_today() |> Date.add(7)

      expect_subscription_list("cus_fail", [])

      expect_saved_sepa_method("cus_fail", "pm_sepa_saved")

      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.expect("POST", "/v1/subscriptions", fn conn ->
        conn
        |> Plug.Conn.put_resp_content_type("application/json")
        |> Plug.Conn.send_resp(500, Jason.encode!(%{"error" => %{"message" => "boom"}}))
      end)

      conn = post_reactivate(conn, member.auth_user_id, start_date)

      assert json_response(conn, 502) == %{
               "errors" => %{"detail" => "Stripe membership reactivation failed"}
             }
    end
  end

  # ── ALE-253: annual fee deferral option ────────────────────────────────
  describe "reactivate annual fee modes" do
    test "accepts deferred_next_year and returns the reactivation", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_deferred")

      expect_reactivation_choreography(%{
        customer_id: "cus_deferred",
        payment_method_id: "pm_sepa_saved",
        monthly_price_id: "price_monthly",
        annual_price_id: "price_annual",
        monthly_subscription_id: "sub_monthly_d",
        annual_subscription_id: "sub_annual_d",
        payment_intent_status: "succeeded"
      })

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today() |> Date.add(7)),
          "annualFeeMode" => "deferred_next_year"
        })

      assert %{
               "data" => %{
                 "paymentState" => "succeeded",
                 "monthlySubscriptionId" => "sub_monthly_d",
                 "annualSubscriptionId" => "sub_annual_d"
               }
             } = json_response(conn, 200)
    end
  end

  describe "reactivate annual fee mode validation" do
    test "returns 422 for an unsupported annualFeeMode", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_bad_mode")

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> post("/api/members/#{member.auth_user_id}/membership/reactivate", %{
          "startDate" => Date.to_iso8601(Date.utc_today()),
          "annualFeeMode" => "charge_me_later"
        })

      assert %{"errors" => %{"detail" => "Invalid membership reactivation payload"}} =
               json_response(conn, 422)
    end
  end

  describe "reactivation preview authorization" do
    test "returns 403 for a caller without a committee role", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer member-token")
        |> get(
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview"
        )

      assert %{"errors" => %{"detail" => "Insufficient role"}} = json_response(conn, 403)
    end

    test "returns 401 without a session", %{conn: conn} do
      conn =
        get(
          conn,
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview"
        )

      assert %{"errors" => %{"detail" => "Unauthorized"}} = json_response(conn, 401)
    end

    test "returns 404 when the member does not exist", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview"
        )

      assert %{"errors" => %{"detail" => "Member not found"}} = json_response(conn, 404)
    end

    test "lets every membership-minting role past the pipeline" do
      Enum.each(@membership_minting_roles, fn role ->
        conn =
          build_conn()
          |> put_req_header("authorization", "Bearer #{role}-token")
          |> get(
            "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview"
          )

        # No member fixture → the request must reach the controller (404).
        # A pipeline rejection would surface as 403 instead.
        response = json_response(conn, 404)

        assert %{"errors" => %{"detail" => "Member not found"}} = response,
               "role #{role} should pass the minting pipeline"
      end)
    end

    test "returns 403 for committee roles without minting authority" do
      Enum.each(@non_minting_committee_roles, fn role ->
        conn =
          build_conn()
          |> put_req_header("authorization", "Bearer #{role}-token")
          |> get(
            "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview"
          )

        assert %{"errors" => %{"detail" => "Insufficient role"}} = json_response(conn, 403),
               "role #{role} must not read saved payment data"
      end)
    end
  end

  describe "reactivation preview" do
    test "summarises the saved SEPA method a reactivation would charge", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_preview")

      expect_saved_sepa_method("cus_preview", "pm_sepa_preview", %{
        "last4" => "1234",
        "bank_code" => "37040044",
        "country" => "DE"
      })

      expect_subscription_list("cus_preview", [
        active_membership_subscription("standard_membership_fee", "sub_monthly_active"),
        lapsed_membership_subscription("annual_membership_fee_revised", "sub_annual_lapsed")
      ])

      conn =
        conn
        |> put_req_header("authorization", "Bearer treasurer-token")
        |> get("/api/members/#{member.auth_user_id}/membership/reactivation-preview")

      assert %{
               "data" => %{
                 "memberId" => returned_member_id,
                 "savedPaymentMethod" => %{
                   "id" => "pm_sepa_preview",
                   "last4" => "1234",
                   "bankCode" => "37040044",
                   "country" => "DE"
                 },
                 "membershipCoverage" => %{
                   "monthly" => "active",
                   "annual" => "lapsed"
                 }
               }
             } = json_response(conn, 200)

      assert returned_member_id == member.auth_user_id
    end

    test "returns a null savedPaymentMethod when no usable method exists", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_preview_empty")

      expect_saved_sepa_methods("cus_preview_empty", [])
      expect_subscription_list("cus_preview_empty", [])

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get("/api/members/#{member.auth_user_id}/membership/reactivation-preview")

      assert %{
               "data" => %{
                 "memberId" => returned_member_id,
                 "savedPaymentMethod" => nil,
                 "membershipCoverage" => %{
                   "monthly" => "lapsed",
                   "annual" => "lapsed"
                 }
               }
             } = json_response(conn, 200)

      assert returned_member_id == member.auth_user_id
    end

    test "returns 502 when the Stripe lookup fails", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_preview_fail")

      StripeHTTPStub.expect(
        "GET",
        "/v1/customers/cus_preview_fail/payment_methods",
        fn conn ->
          conn
          |> Plug.Conn.put_resp_content_type("application/json")
          |> Plug.Conn.send_resp(500, Jason.encode!(%{"error" => %{"message" => "boom"}}))
        end
      )

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get("/api/members/#{member.auth_user_id}/membership/reactivation-preview")

      assert %{"errors" => %{"detail" => "Stripe payment-method lookup failed"}} =
               json_response(conn, 502)
    end
  end

  # ALE-254: Stripe-computed amounts behind the operator modal's
  # pre-confirmation preview.
  describe "reactivation amounts preview" do
    @monthly_initial_amount 1500
    @monthly_recurring_amount 4200
    @annual_initial_amount 31_500
    @annual_recurring_amount 36_000

    test "keeps the minting pipeline in front of the amounts read", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer coach-token")
        |> get(
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview/amounts?startDate=#{Date.to_iso8601(Date.utc_today())}"
        )

      assert %{"errors" => %{"detail" => "Insufficient role"}} = json_response(conn, 403)
    end

    test "returns 401 without a session", %{conn: conn} do
      conn =
        get(
          conn,
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview/amounts?startDate=#{Date.to_iso8601(Date.utc_today())}"
        )

      assert %{"errors" => %{"detail" => "Unauthorized"}} = json_response(conn, 401)
    end

    test "returns Stripe-computed amounts for a start date of today", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts")

      opts = amounts_opts("price_monthly", "price_annual", Date.utc_today())

      expect_subscription_list("cus_amounts", [])
      expect_amounts_previews(opts)

      conn =
        conn
        |> put_req_header("authorization", "Bearer treasurer-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      expected_due_today = @monthly_initial_amount + @annual_initial_amount

      assert %{
               "data" => %{
                 "dueToday" => %{"amount" => due_today, "currency" => "EUR", "precision" => 2},
                 "proratedMonthlyPrice" => %{
                   "amount" => @monthly_initial_amount,
                   "currency" => "EUR",
                   "precision" => 2
                 },
                 "proratedAnnualPrice" => %{
                   "amount" => @annual_initial_amount,
                   "currency" => "EUR",
                   "precision" => 2
                 },
                 "monthlyFee" => %{
                   "amount" => @monthly_recurring_amount,
                   "currency" => "EUR",
                   "precision" => 2
                 },
                 "annualFee" => %{
                   "amount" => @annual_recurring_amount,
                   "currency" => "EUR",
                   "precision" => 2
                 },
                 "monthlyBillingStart" => monthly_billing_start,
                 "annualBillingStart" => annual_billing_start
               }
             } = json_response(conn, 200)

      assert due_today == expected_due_today
      # The dates the stubbed previews were asserted to anchor at (ALE-423).
      assert monthly_billing_start == Date.to_iso8601(monthly_anchor_date(Date.utc_today()))
      assert annual_billing_start == Date.to_iso8601(january_anchor_date())
    end

    test "previews only the monthly subscription when annual coverage is active", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_monthly_only")

      expect_subscription_list("cus_amounts_monthly_only", [
        lapsed_membership_subscription("standard_membership_fee", "sub_monthly_lapsed"),
        active_membership_subscription("annual_membership_fee_revised", "sub_annual_active")
      ])

      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
        params = StripeHTTPStub.form(conn)

        assert params["subscription_details[items][0][price]"] == "price_monthly"

        amount =
          if params["subscription_details[start_date]"],
            do: @monthly_recurring_amount,
            else: @monthly_initial_amount

        stripe_json(conn, preview_invoice_json(:monthly, amount))
      end)

      conn =
        conn
        |> put_req_header("authorization", "Bearer treasurer-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{
               "data" => %{
                 "dueToday" => %{"amount" => @monthly_initial_amount},
                 "proratedMonthlyPrice" => %{"amount" => @monthly_initial_amount},
                 "monthlyFee" => %{"amount" => @monthly_recurring_amount},
                 "proratedAnnualPrice" => %{"amount" => 0},
                 "annualFee" => %{"amount" => 0}
               }
             } = json_response(conn, 200)
    end

    test "previews only the annual subscription when monthly coverage is active", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_annual_only")

      expect_subscription_list("cus_amounts_annual_only", [
        active_membership_subscription("standard_membership_fee", "sub_monthly_active"),
        lapsed_membership_subscription("annual_membership_fee_revised", "sub_annual_lapsed")
      ])

      expect_membership_prices("price_monthly", "price_annual")

      StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
        params = StripeHTTPStub.form(conn)

        assert params["subscription_details[items][0][price]"] == "price_annual"

        amount =
          if Map.has_key?(params, "subscription_details[billing_cycle_anchor]"),
            do: @annual_initial_amount,
            else: @annual_recurring_amount

        stripe_json(conn, preview_invoice_json(:annual, amount))
      end)

      conn =
        conn
        |> put_req_header("authorization", "Bearer treasurer-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{
               "data" => %{
                 "dueToday" => %{"amount" => @annual_initial_amount},
                 "proratedMonthlyPrice" => %{"amount" => 0},
                 "monthlyFee" => %{"amount" => 0},
                 "proratedAnnualPrice" => %{"amount" => @annual_initial_amount},
                 "annualFee" => %{"amount" => @annual_recurring_amount}
               }
             } = json_response(conn, 200)
    end

    test "anchors the monthly first-invoice preview at the first of next month", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_future")
      start_date = Date.add(Date.utc_today(), 10)

      opts = amounts_opts("price_monthly_f", "price_annual_f", start_date)

      expect_subscription_list("cus_amounts_future", [])
      expect_amounts_previews(opts)

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(start_date)
        )

      assert %{
               "data" => %{
                 "dueToday" => %{"amount" => due_today},
                 "proratedMonthlyPrice" => %{"amount" => @monthly_initial_amount},
                 "proratedAnnualPrice" => %{"amount" => @annual_initial_amount},
                 "monthlyBillingStart" => monthly_billing_start
               }
             } = json_response(conn, 200)

      assert due_today == @annual_initial_amount
      assert monthly_billing_start == Date.to_iso8601(monthly_anchor_date(start_date))
    end

    test "excludes the annual fee from dueToday in deferred_next_year mode", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_deferred")

      opts =
        amounts_opts("price_monthly_pd", "price_annual_pd", Date.utc_today(), :deferred_next_year)

      expect_subscription_list("cus_amounts_deferred", [])
      expect_amounts_previews(opts)

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today()),
          annualFeeMode: "deferred_next_year"
        )

      # Nothing is charged today for the annual fee — its subscription waits
      # on a trial until next January's anchor — so only the monthly first
      # invoice is due today. The recurring annual fee still previews at its
      # January anchor (asserted by the stub).
      assert %{
               "data" => %{
                 "dueToday" => %{"amount" => @monthly_initial_amount},
                 "proratedMonthlyPrice" => %{"amount" => @monthly_initial_amount},
                 "proratedAnnualPrice" => %{"amount" => 0},
                 "annualFee" => %{"amount" => @annual_recurring_amount},
                 "annualBillingStart" => annual_billing_start
               }
             } = json_response(conn, 200)

      # The deferred annual subscription's trial ends on this date.
      assert annual_billing_start == Date.to_iso8601(january_anchor_date())
    end

    test "returns 422 when annualFeeMode is not a known mode", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_bad_mode")

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today()),
          annualFeeMode: "whenever"
        )

      assert %{"errors" => %{"detail" => detail}} = json_response(conn, 422)
      assert detail =~ "Invalid membership reactivation"
    end

    test "does not look up payment methods", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_only")
      opts = amounts_opts("price_monthly_o", "price_annual_o", Date.utc_today())

      expect_subscription_list("cus_amounts_only", [])
      expect_amounts_previews(opts)

      # No payment-method route is registered, so any lookup would raise
      # rather than silently passing.
      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{"data" => %{}} = json_response(conn, 200)
    end

    test "returns 422 when startDate is missing, malformed, or out of range", %{conn: _conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_invalid")

      base = "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts"
      headers = [authorization: "Bearer admin-token"]

      past = Date.add(Date.utc_today(), -1)
      too_far = Date.add(Date.utc_today(), 367)

      for {label, query} <- [
            {"missing", []},
            {"malformed", [startDate: "not-a-date"]},
            {"past", [startDate: Date.to_iso8601(past)]},
            {"beyond-max-window", [startDate: Date.to_iso8601(too_far)]}
          ] do
        conn =
          build_conn()
          |> put_req_header("authorization", Keyword.fetch!(headers, :authorization))
          |> get(base, query)

        assert %{"errors" => %{"detail" => detail}} = json_response(conn, 422), label
        assert detail =~ "Invalid membership reactivation", label
      end
    end

    test "returns 404 when the member does not exist", %{conn: conn} do
      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/11111111-1111-1111-1111-111111111111/membership/reactivation-preview/amounts?startDate=#{Date.to_iso8601(Date.utc_today())}"
        )

      assert %{"errors" => %{"detail" => "Member not found"}} = json_response(conn, 404)
    end

    test "returns 502 when a Stripe invoice preview fails", %{conn: conn} do
      member = insert_member(is_active: false, customer_id: "cus_amounts_fail")
      opts = amounts_opts("price_monthly_x", "price_annual_x", Date.utc_today())

      expect_subscription_list("cus_amounts_fail", [])
      expect_membership_prices(opts.monthly_price_id, opts.annual_price_id)

      StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
        conn
        |> Plug.Conn.put_resp_content_type("application/json")
        |> Plug.Conn.send_resp(500, Jason.encode!(%{"error" => %{"message" => "boom"}}))
      end)

      conn =
        conn
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{"errors" => %{"detail" => "Stripe membership cost preview failed"}} =
               json_response(conn, 502)
    end

    test "returns 502 (not a crash) when the membership price lookup fails", %{conn: _conn} do
      # Regression (spec review): internal price-lookup error tuples used to
      # escape preview_amounts/1 and fall through the controller case as a
      # 500. Every Stripe failure must surface as the graceful 502.
      # Stripe answers 200 but has no active membership prices
      # → internal {:price_not_found, _}.
      StripeHTTPStub.expect("GET", "/v1/prices", fn conn ->
        stripe_json(conn, %{"object" => "list", "data" => [], "has_more" => false})
      end)

      member_empty =
        insert_member(is_active: false, customer_id: "cus_amounts_no_prices")

      expect_subscription_list("cus_amounts_no_prices", [])

      empty_conn =
        build_conn()
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member_empty.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{"errors" => %{"detail" => "Stripe membership cost preview failed"}} =
               json_response(empty_conn, 502)

      # Stripe answers 500 → internal {:stripe, _}.
      StripeHTTPStub.expect("GET", "/v1/prices", fn conn ->
        conn
        |> Plug.Conn.put_resp_content_type("application/json")
        |> Plug.Conn.send_resp(500, Jason.encode!(%{"error" => %{"message" => "boom"}}))
      end)

      member_500 =
        insert_member(is_active: false, customer_id: "cus_amounts_prices_500")

      expect_subscription_list("cus_amounts_prices_500", [])

      failing_prices_conn =
        build_conn()
        |> put_req_header("authorization", "Bearer admin-token")
        |> get(
          "/api/members/#{member_500.auth_user_id}/membership/reactivation-preview/amounts",
          startDate: Date.to_iso8601(Date.utc_today())
        )

      assert %{"errors" => %{"detail" => "Stripe membership cost preview failed"}} =
               json_response(failing_prices_conn, 502)
    end
  end

  defp insert_member(attrs) do
    today = Date.utc_today()
    date_of_birth = %{today | year: today.year - Keyword.get(attrs, :age, 20)}

    Dhc.MemberFixtures.member_fixture(
      gender: Keyword.get(attrs, :gender, "man (cis)"),
      date_of_birth: date_of_birth,
      preferred_weapon: Keyword.get(attrs, :preferred_weapon, ["longsword"]),
      is_active: Keyword.get(attrs, :is_active, true),
      first_name: Keyword.get(attrs, :first_name, "Test"),
      last_name: Keyword.get(attrs, :last_name, "Member"),
      subscription_paused_until: Keyword.get(attrs, :subscription_paused_until),
      auth_user_id: Keyword.get(attrs, :auth_user_id),
      email: Keyword.get(attrs, :email),
      phone_number: Keyword.get(attrs, :phone_number),
      customer_id: Keyword.get(attrs, :customer_id)
    )
  end

  defp assert_member_active(customer_id) do
    profile =
      Dhc.Repo.one!(
        from up in Dhc.UserProfiles.UserProfile,
          where: up.customer_id == ^customer_id,
          select: %{id: up.id, is_active: up.is_active}
      )

    assert profile.is_active, "reactivation must restore member access"
  end

  defp assert_member_unpaused(member_id) do
    member = Dhc.Repo.get!(Dhc.MemberProfiles.MemberProfile, member_id)

    assert is_nil(member.subscription_paused_until),
           "reactivation must clear the stale local pause projection"
  end

  defp post_reactivate(conn, member_id, start_date) do
    payload =
      case start_date do
        nil -> %{}
        date -> %{"startDate" => Date.to_iso8601(date)}
      end

    conn
    |> put_req_header("authorization", "Bearer admin-token")
    |> post("/api/members/#{member_id}/membership/reactivate", payload)
  end

  defp midnight_unix(date) do
    date |> DateTime.new!(~T[00:00:00], "Etc/UTC") |> DateTime.to_unix()
  end

  defp expect_saved_sepa_method(customer_id, payment_method_id, sepa_debit \\ nil) do
    expect_saved_sepa_methods(customer_id, [
      %{
        "id" => payment_method_id,
        "type" => "sepa_debit",
        # Real Stripe omits last4 unless the method was used at least once;
        # the reactivation fixtures keep the minimal legacy shape.
        "sepa_debit" => sepa_debit || %{"bank_code" => "37040044", "country" => "DE"}
      }
    ])
  end

  defp expect_saved_sepa_methods(customer_id, methods) do
    StripeHTTPStub.stub("GET", "/v1/customers/#{customer_id}/payment_methods", fn conn ->
      assert conn.query_params["type"] == "sepa_debit"

      stripe_json(conn, %{
        "object" => "list",
        "data" => methods,
        "has_more" => false
      })
    end)
  end

  defp expect_membership_prices(monthly_price_id, annual_price_id) do
    lookup_to_price = %{
      "standard_membership_fee" => monthly_price_id,
      "annual_membership_fee_revised" => annual_price_id
    }

    StripeHTTPStub.stub("GET", "/v1/prices", fn conn ->
      # Plug decodes `lookup_keys[]=` into a list under "lookup_keys".
      assert [lookup_key] = conn.query_params["lookup_keys"]
      price_id = Map.fetch!(lookup_to_price, lookup_key)

      stripe_json(conn, %{
        "object" => "list",
        "data" => [%{"id" => price_id, "lookup_key" => lookup_key}],
        "has_more" => false
      })
    end)
  end

  # Stubs the full reactivation choreography against Stripe:
  #
  #   GET /v1/subscriptions          → no live memberships (guard passes)
  #   GET .../payment_methods        → one saved SEPA method
  #   GET /v1/prices                 → monthly + annual lookup-key prices
  #   POST /v1/subscriptions         → monthly then annual (branching on the
  #                                    billing_cycle_anchor form param)
  #   POST .../payment_intents/:id/confirm → scripted PI status
  #
  # Every mutating call's Idempotency-Key header is asserted to carry the
  # deterministic `membership-reactivate:<member>:<date>` namespace.
  # Stubs the Stripe calls one reactivation makes and answers with the given
  # ids. The request protocol (subscription params, idempotency keys, confirm
  # body) is asserted once in `Dhc.Membership.ReactivationTest`.
  defp expect_reactivation_choreography(opts) do
    expect_subscription_list(opts.customer_id, Map.get(opts, :existing_subscriptions, []))
    expect_saved_sepa_method(opts.customer_id, opts.payment_method_id)
    expect_membership_prices(opts.monthly_price_id, opts.annual_price_id)
    assert_confirm_body = Map.get(opts, :assert_confirm_body)

    StripeHTTPStub.stub("POST", "/v1/subscriptions", fn conn ->
      params = StripeHTTPStub.form(conn)

      sub_id =
        if params["metadata[kind]"] == "monthly",
          do: opts.monthly_subscription_id,
          else: opts.annual_subscription_id

      # A subscription that starts later (a future start date or a deferred
      # annual fee) is trialing with no first invoice to confirm.
      if Map.has_key?(params, "trial_end"),
        do: stripe_json(conn, trialing_subscription_json(sub_id)),
        else: stripe_json(conn, incomplete_subscription_json(sub_id))
    end)

    for sub_id <- [opts.monthly_subscription_id, opts.annual_subscription_id] do
      payment_intent_id = "pi_#{sub_id}"

      StripeHTTPStub.stub("POST", "/v1/payment_intents/#{payment_intent_id}/confirm", fn conn ->
        assert_optional_confirm_body(assert_confirm_body, StripeHTTPStub.form(conn))
        stripe_json(conn, %{"id" => payment_intent_id, "status" => opts.payment_intent_status})
      end)
    end
  end

  defp assert_optional_confirm_body(nil, _params), do: :ok
  defp assert_optional_confirm_body(assertion, params), do: assertion.(params)

  defp trialing_subscription_json(subscription_id) do
    %{
      "id" => subscription_id,
      "status" => "trialing",
      "latest_invoice" => %{
        "id" => "in_#{subscription_id}",
        "status" => "paid",
        "amount_due" => 0,
        "amount_paid" => 0,
        "payments" => %{"data" => []}
      }
    }
  end

  defp incomplete_subscription_json(subscription_id) do
    %{
      "id" => subscription_id,
      "status" => "incomplete",
      "latest_invoice" => %{
        "id" => "in_#{subscription_id}",
        "status" => "open",
        "amount_due" => 4200,
        "payments" => %{
          "data" => [
            %{"payment" => %{"payment_intent" => "pi_#{subscription_id}"}}
          ]
        }
      }
    }
  end

  defp expect_subscription_list(customer_id, subscriptions) do
    StripeHTTPStub.stub("GET", "/v1/subscriptions", fn conn ->
      assert conn.query_params["customer"] == customer_id

      stripe_json(conn, %{
        "object" => "list",
        "data" => subscriptions,
        "has_more" => false
      })
    end)
  end

  # Options for `expect_amounts_previews/2`: pins which invoice amount each
  # create_preview branch returns and which anchor parameters the command's
  # preview must mirror (ALE-254). The annual anchor mirrors the mode being
  # previewed (ALE-253): prorated resolves to creation time-of-day UTC,
  # deferred pins midnight of the January date.
  defp amounts_opts(monthly_price_id, annual_price_id, start_date, mode \\ :prorated_now) do
    %{
      monthly_price_id: monthly_price_id,
      annual_price_id: annual_price_id,
      monthly_anchor: monthly_anchor_unix(start_date),
      monthly_start_date:
        if(Date.compare(start_date, Date.utc_today()) == :gt,
          do: midnight_unix(start_date)
        ),
      annual_initial_anchor: january_anchor_now_unix(),
      annual_recurring_anchor:
        if(mode == :deferred_next_year,
          do: january_anchor_midnight_unix(),
          else: january_anchor_now_unix()
        ),
      invoices: %{
        monthly_initial: @monthly_initial_amount,
        monthly_recurring: @monthly_recurring_amount,
        annual_initial: @annual_initial_amount,
        annual_recurring: @annual_recurring_amount
      }
    }
  end

  # Stubs GET /v1/prices plus the four POST /v1/invoices/create_preview calls
  # a reactivation amounts preview performs, branching on the subscription
  # price and date key:
  #
  #   monthly price + billing_cycle_anchor → prorated first invoice to next month
  #   monthly price + start_date           → upcoming full monthly period
  #   annual price  + billing_cycle_anchor → prorated annual fee to January
  #   annual price  + start_date           → upcoming full annual period
  defp expect_amounts_previews(opts) do
    expect_membership_prices(opts.monthly_price_id, opts.annual_price_id)

    StripeHTTPStub.stub("POST", "/v1/invoices/create_preview", fn conn ->
      params = StripeHTTPStub.form(conn)
      anchor_key = "subscription_details[billing_cycle_anchor]"
      start_key = "subscription_details[start_date]"
      assert params["subscription_details[items][0][quantity]"] == "1"

      price_id = Map.fetch!(params, "subscription_details[items][0][price]")
      anchored? = Map.has_key?(params, anchor_key)
      start_dated? = Map.has_key?(params, start_key)

      kind = preview_kind(price_id, anchored?, start_dated?, params, opts, anchor_key, start_key)

      stripe_json(conn, preview_invoice_json(kind, Map.fetch!(opts.invoices, kind)))
    end)
  end

  defp preview_kind(price_id, anchored?, start_dated?, params, opts, anchor_key, start_key) do
    cond do
      price_id == opts.monthly_price_id ->
        monthly_preview_kind(anchored?, start_dated?, params, opts, anchor_key, start_key)

      price_id == opts.annual_price_id ->
        annual_preview_kind(anchored?, params, opts, anchor_key, start_key)

      true ->
        flunk("unexpected create_preview price #{inspect(price_id)}")
    end
  end

  defp monthly_preview_kind(true, _start_dated?, params, opts, anchor_key, start_key) do
    assert params[anchor_key] == Integer.to_string(opts.monthly_anchor)
    assert_optional_unix(params[start_key], opts.monthly_start_date)
    :monthly_initial
  end

  defp monthly_preview_kind(false, true, params, opts, _anchor_key, start_key) do
    assert params[start_key] == Integer.to_string(opts.monthly_anchor)
    :monthly_recurring
  end

  defp annual_preview_kind(true, params, opts, anchor_key, _start_key) do
    # The command resolves billing_cycle_anchor_config to next Jan 7 at
    # creation time-of-day UTC; tolerate second-level drift.
    assert abs(String.to_integer(params[anchor_key]) - opts.annual_initial_anchor) <= 60
    :annual_initial
  end

  defp annual_preview_kind(false, params, opts, _anchor_key, start_key) do
    assert String.to_integer(params[start_key]) == opts.annual_recurring_anchor
    :annual_recurring
  end

  defp preview_invoice_json(kind, amount) do
    %{
      "id" => "in_preview_#{kind}",
      "object" => "invoice",
      "currency" => "eur",
      "amount_due" => amount,
      "subtotal" => amount
    }
  end

  # Mirrors the documented annual anchor rule: the next January 7 at the
  # current UTC time-of-day (billing_cycle_anchor_config resolution).
  defp january_anchor_now_unix do
    now = Time.utc_now()

    DateTime.new!(january_anchor_date(), %{now | microsecond: {0, 0}}, "Etc/UTC")
    |> DateTime.to_unix()
  end

  # Mirrors the deferred annual's deterministic trial_end: next January 7 at
  # midnight UTC.
  defp january_anchor_midnight_unix do
    date = january_anchor_date()

    DateTime.new!(date, ~T[00:00:00], "Etc/UTC")
    |> DateTime.to_unix()
  end

  defp january_anchor_date do
    today = Date.utc_today()
    candidate = Date.new!(today.year, 1, 7)

    if Date.compare(candidate, today) == :gt,
      do: candidate,
      else: Date.new!(today.year + 1, 1, 7)
  end

  defp monthly_anchor_unix(start_date), do: midnight_unix(monthly_anchor_date(start_date))

  defp monthly_anchor_date(start_date) do
    case start_date.month do
      12 -> Date.new!(start_date.year + 1, 1, 1)
      month -> Date.new!(start_date.year, month + 1, 1)
    end
  end

  defp assert_optional_unix(nil, nil), do: :ok
  defp assert_optional_unix(actual, expected), do: assert(actual == Integer.to_string(expected))

  defp membership_subscription(lookup_key, subscription_id, status) do
    lookup_key
    |> active_membership_subscription(subscription_id)
    |> Map.put("status", status)
  end

  defp set_inactivity_reason(customer_id, reason) do
    Dhc.Repo.update_all(
      from(up in Dhc.UserProfiles.UserProfile, where: up.customer_id == ^customer_id),
      set: [inactivity_reason: reason]
    )
  end

  defp inactivity_reason(customer_id) do
    Dhc.Repo.one!(
      from up in Dhc.UserProfiles.UserProfile,
        where: up.customer_id == ^customer_id,
        select: up.inactivity_reason
    )
  end

  defp active_membership_subscription(lookup_key, subscription_id) do
    %{
      "id" => subscription_id,
      "status" => "active",
      "pause_collection" => nil,
      "items" => %{
        "data" => [
          %{"price" => %{"lookup_key" => lookup_key}}
        ]
      }
    }
  end

  defp owned_by_reactivation(subscription, start_date, created_at) do
    Map.merge(subscription, %{
      "created" => DateTime.to_unix(created_at),
      "metadata" => %{
        "purpose" => "membership-reactivation",
        "reactivation_start_date" => Date.to_iso8601(start_date)
      }
    })
  end

  defp lapsed_membership_subscription(lookup_key, subscription_id) do
    %{
      "id" => subscription_id,
      "status" => "canceled",
      "pause_collection" => nil,
      "items" => %{
        "data" => [
          %{"price" => %{"lookup_key" => lookup_key}}
        ]
      }
    }
  end

  defp canceled_paused_membership_subscription(lookup_key, subscription_id) do
    %{
      "id" => subscription_id,
      "status" => "canceled",
      "pause_collection" => %{"behavior" => "void"},
      "items" => %{
        "data" => [
          %{"price" => %{"lookup_key" => lookup_key}}
        ]
      }
    }
  end

  defp paused_membership_subscription do
    %{
      "id" => "sub_membership",
      "status" => "active",
      "pause_collection" => %{"behavior" => "void"},
      "items" => %{
        "data" => [
          %{"price" => %{"lookup_key" => "standard_membership_fee"}}
        ]
      }
    }
  end

  defp stripe_json(conn, body) do
    conn
    |> Plug.Conn.put_resp_content_type("application/json")
    |> Plug.Conn.send_resp(200, Jason.encode!(body))
  end
end
