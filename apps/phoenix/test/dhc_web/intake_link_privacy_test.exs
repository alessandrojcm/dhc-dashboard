defmodule DhcWeb.IntakeLinkPrivacyTest do
  use ExUnit.Case, async: true

  alias DhcWeb.IntakeLinkPrivacy

  @token "q2FvZ0xk3W_example-token"

  describe "redact/1" do
    test "redacts a plain Intake path" do
      assert IntakeLinkPrivacy.redact("/api/beginners/intake/#{@token}/payment") ==
               "/api/beginners/intake/[REDACTED]/payment"
    end

    test "redacts a percent-encoded path in a query, in either hex case" do
      assert IntakeLinkPrivacy.redact(
               "https://app.example.com/login?next=%2Fbeginners%2Fintake%2F#{@token}%2Fpayment"
             ) ==
               "https://app.example.com/login?next=%2Fbeginners%2Fintake%2F[REDACTED]%2Fpayment"

      assert IntakeLinkPrivacy.redact("/login?next=%2fbeginners%2fintake%2f#{@token}&x=1") ==
               "/login?next=%2fbeginners%2fintake%2f[REDACTED]&x=1"
    end

    test "never consumes a quote or a backslash" do
      assert IntakeLinkPrivacy.redact(~s(beginners/intake/#{@token}"\\)) ==
               ~s(beginners/intake/[REDACTED]"\\)
    end

    test "leaves other paths alone" do
      assert IntakeLinkPrivacy.redact("/dashboard/beginners-workshop") ==
               "/dashboard/beginners-workshop"
    end
  end

  test "an encoded Intake path is an Intake path" do
    assert IntakeLinkPrivacy.intake_path?("/x?next=%2Fbeginners%2Fintake%2F#{@token}")
  end
end
