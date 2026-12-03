defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTax do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTax
  """

  @type t :: %__MODULE__{
          tax_exempt_indicator: boolean | nil,
          tax_items:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTaxItem.t()
            ]
            | nil
        }

  defstruct [:tax_exempt_indicator, :tax_items]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      tax_exempt_indicator: :boolean,
      tax_items: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTaxItem,
         :t}
      ]
    ]
  end
end
