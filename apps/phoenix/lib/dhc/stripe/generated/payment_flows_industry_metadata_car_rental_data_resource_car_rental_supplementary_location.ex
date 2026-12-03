defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation
  """

  @type t :: %__MODULE__{
          address: Dhc.Stripe.Address.t() | nil,
          location_name: String.t() | nil,
          time: integer | nil
        }

  defstruct [:address, :location_name, :time]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [address: {Dhc.Stripe.Address, :t}, location_name: :string, time: {:integer, "unix-time"}]
  end
end
