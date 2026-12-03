defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryExtraCharge do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryExtraCharge
  """

  @type t :: %__MODULE__{amount: integer | nil, type: String.t() | nil}

  defstruct [:amount, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: :integer,
      type:
        {:enum,
         [
           "extra_mileage",
           "gas",
           "gps",
           "late_charge",
           "one_way_drop_off",
           "other",
           "parking",
           "phone",
           "regular_mileage",
           "towing"
         ]}
    ]
  end
end
