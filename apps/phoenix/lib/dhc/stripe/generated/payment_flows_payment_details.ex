defmodule Dhc.Stripe.PaymentFlowsPaymentDetails do
  @moduledoc """
  Provides struct and type for a PaymentFlowsPaymentDetails
  """

  @type t :: %__MODULE__{
          car_rental_data:
            [Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRental.t()] | nil,
          customer_reference: String.t() | nil,
          lodging_data:
            [Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodging.t()] | nil,
          order_reference: String.t() | nil
        }

  defstruct [:car_rental_data, :customer_reference, :lodging_data, :order_reference]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      car_rental_data: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRental, :t}
      ],
      customer_reference: :string,
      lodging_data: [{Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodging, :t}],
      order_reference: :string
    ]
  end
end
