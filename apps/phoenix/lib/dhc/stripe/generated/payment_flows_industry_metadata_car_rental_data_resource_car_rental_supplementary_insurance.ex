defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryInsurance do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryInsurance
  """

  @type t :: %__MODULE__{
          amount: integer | nil,
          currency: String.t() | nil,
          insurance_company_name: String.t() | nil,
          insurance_type: String.t() | nil
        }

  defstruct [:amount, :currency, :insurance_company_name, :insurance_type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: :integer,
      currency: {:string, "currency"},
      insurance_company_name: :string,
      insurance_type:
        {:enum,
         [
           "liability_supplement",
           "loss_damage_waiver",
           "other",
           "partial_damage_waiver",
           "personal_accident",
           "personal_effects"
         ]}
    ]
  end
end
