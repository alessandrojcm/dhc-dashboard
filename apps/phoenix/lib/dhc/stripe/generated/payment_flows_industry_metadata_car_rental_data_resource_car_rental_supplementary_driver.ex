defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDriver do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDriver
  """

  @type t :: %__MODULE__{
          date_of_birth:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDateOfBirth.t()
            | nil,
          driver_identification_number: String.t() | nil,
          driver_tax_number: String.t() | nil,
          name: String.t() | nil
        }

  defstruct [:date_of_birth, :driver_identification_number, :driver_tax_number, :name]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      date_of_birth:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDateOfBirth,
         :t},
      driver_identification_number: :string,
      driver_tax_number: :string,
      name: :string
    ]
  end
end
