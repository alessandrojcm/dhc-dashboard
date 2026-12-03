defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryDiscount do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryDiscount
  """

  @type t :: %__MODULE__{corporate_client_code: String.t() | nil, coupon: String.t() | nil}

  defstruct [:corporate_client_code, :coupon]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [corporate_client_code: :string, coupon: :string]
  end
end
