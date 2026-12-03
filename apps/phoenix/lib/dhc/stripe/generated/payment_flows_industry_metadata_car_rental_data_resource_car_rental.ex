defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRental do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRental
  """

  @type t :: %__MODULE__{
          affiliate:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryAffiliate.t()
            | nil,
          booking_number: String.t() | nil,
          carrier_name: String.t() | nil,
          customer_service_phone_number: String.t() | nil,
          days_rented: integer | nil,
          distance:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDistance.t()
            | nil,
          drivers:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDriver.t()
            ]
            | nil,
          drop_off:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation.t()
            | nil,
          insurances:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryInsurance.t()
            ]
            | nil,
          no_show_indicator: boolean | nil,
          pickup:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation.t()
            | nil,
          renter_name: String.t() | nil,
          total:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTotal.t()
            | nil,
          vehicle:
            Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryVehicle.t()
            | nil
        }

  defstruct [
    :affiliate,
    :booking_number,
    :carrier_name,
    :customer_service_phone_number,
    :days_rented,
    :distance,
    :drivers,
    :drop_off,
    :insurances,
    :no_show_indicator,
    :pickup,
    :renter_name,
    :total,
    :vehicle
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      affiliate:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryAffiliate,
         :t},
      booking_number: :string,
      carrier_name: :string,
      customer_service_phone_number: :string,
      days_rented: :integer,
      distance:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDistance,
         :t},
      drivers: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryDriver,
         :t}
      ],
      drop_off:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation,
         :t},
      insurances: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryInsurance,
         :t}
      ],
      no_show_indicator: :boolean,
      pickup:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryLocation,
         :t},
      renter_name: :string,
      total:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryTotal,
         :t},
      vehicle:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryVehicle,
         :t}
    ]
  end
end
