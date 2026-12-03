defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDistance do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDistance
  """

  @type t :: %__MODULE__{amount: integer | nil, unit: String.t() | nil}

  defstruct [:amount, :unit]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [amount: :integer, unit: {:enum, ["kilometers", "miles"]}]
  end
end
