defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTaxItem do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTaxItem
  """

  @type t :: %__MODULE__{amount: integer | nil, rate: integer | nil, type: String.t() | nil}

  defstruct [:amount, :rate, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [amount: :integer, rate: :integer, type: :string]
  end
end
