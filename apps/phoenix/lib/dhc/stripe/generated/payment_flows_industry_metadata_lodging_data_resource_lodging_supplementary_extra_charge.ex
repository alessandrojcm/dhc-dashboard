defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryExtraCharge do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryExtraCharge
  """

  @type t :: %__MODULE__{amount: integer | nil, type: String.t() | nil}

  defstruct [:amount, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: :integer,
      type: {:enum, ["gift_shop", "laundry", "mini_bar", "other", "phone", "restaurant"]}
    ]
  end
end
