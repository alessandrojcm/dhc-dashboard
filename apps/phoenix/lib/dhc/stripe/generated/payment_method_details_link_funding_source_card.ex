defmodule Dhc.Stripe.PaymentMethodDetailsLinkFundingSourceCard do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsLinkFundingSourceCard
  """

  @type t :: %__MODULE__{
          amount_authorized: integer | nil,
          authorization_code: String.t() | nil,
          brand: String.t() | nil,
          checks: Dhc.Stripe.PaymentMethodDetailsCardChecks.t() | nil,
          country: String.t() | nil,
          electronic_commerce_indicator: String.t() | nil,
          exp_month: integer,
          exp_year: integer,
          fingerprint: String.t() | nil,
          funding: String.t() | nil,
          last4: String.t() | nil,
          network: String.t() | nil,
          network_token: Dhc.Stripe.PaymentMethodDetailsCardNetworkToken.t() | nil,
          network_transaction_id: String.t() | nil,
          regulated_status: String.t() | nil,
          three_d_secure: Dhc.Stripe.ThreeDSecureDetailsCharge.t() | nil,
          transaction_link_id: String.t() | nil
        }

  defstruct [
    :amount_authorized,
    :authorization_code,
    :brand,
    :checks,
    :country,
    :electronic_commerce_indicator,
    :exp_month,
    :exp_year,
    :fingerprint,
    :funding,
    :last4,
    :network,
    :network_token,
    :network_transaction_id,
    :regulated_status,
    :three_d_secure,
    :transaction_link_id
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount_authorized: :integer,
      authorization_code: :string,
      brand: :string,
      checks: {Dhc.Stripe.PaymentMethodDetailsCardChecks, :t},
      country: :string,
      electronic_commerce_indicator: :string,
      exp_month: :integer,
      exp_year: :integer,
      fingerprint: :string,
      funding: :string,
      last4: :string,
      network: :string,
      network_token: {Dhc.Stripe.PaymentMethodDetailsCardNetworkToken, :t},
      network_transaction_id: :string,
      regulated_status: {:enum, ["regulated", "unregulated"]},
      three_d_secure: {Dhc.Stripe.ThreeDSecureDetailsCharge, :t},
      transaction_link_id: :string
    ]
  end
end
