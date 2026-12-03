defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDiscounts do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDiscounts
  """

  @type t :: %__MODULE__{
          corporate_client_code: String.t() | nil,
          coupon: String.t() | nil,
          maximum_free_miles_or_kilometers: integer | nil
        }

  defstruct [:corporate_client_code, :coupon, :maximum_free_miles_or_kilometers]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [corporate_client_code: :string, coupon: :string, maximum_free_miles_or_kilometers: :integer]
  end
end
