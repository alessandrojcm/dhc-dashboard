defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTotal do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTotal
  """

  @type t :: %__MODULE__{
          amount: integer | nil,
          cash_advances: integer | nil,
          currency: String.t() | nil,
          discounts:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryDiscount.t()
            | nil,
          extra_charges:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryExtraCharge.t()
            ]
            | nil,
          prepaid_amount: integer | nil,
          tax:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTax.t()
            | nil
        }

  defstruct [
    :amount,
    :cash_advances,
    :currency,
    :discounts,
    :extra_charges,
    :prepaid_amount,
    :tax
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: :integer,
      cash_advances: :integer,
      currency: {:string, "currency"},
      discounts:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryDiscount,
         :t},
      extra_charges: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryExtraCharge,
         :t}
      ],
      prepaid_amount: :integer,
      tax: {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTax, :t}
    ]
  end
end
