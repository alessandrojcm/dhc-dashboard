defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTotal do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTotal
  """

  @type t :: %__MODULE__{
          amount: integer | nil,
          currency: String.t() | nil,
          discounts:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDiscounts.t()
            | nil,
          extra_charges:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryExtraCharge.t()
            ]
            | nil,
          rate_per_unit: integer | nil,
          rate_unit: String.t() | nil,
          tax:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTax.t()
            | nil
        }

  defstruct [:amount, :currency, :discounts, :extra_charges, :rate_per_unit, :rate_unit, :tax]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: :integer,
      currency: :string,
      discounts:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDiscounts,
         :t},
      extra_charges: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryExtraCharge,
         :t}
      ],
      rate_per_unit: :integer,
      rate_unit: {:enum, ["kilometers", "miles"]},
      tax:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTax,
         :t}
    ]
  end
end
