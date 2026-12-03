defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodging do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodging
  """

  @type t :: %__MODULE__{
          accommodation:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAccommodation.t()
            | nil,
          affiliate:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAffiliate.t()
            | nil,
          booking_number: String.t() | nil,
          checkin_at: integer | nil,
          checkout_at: integer | nil,
          customer_service_phone_number: String.t() | nil,
          fire_safety_act_compliance_indicator: boolean | nil,
          guests:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryGuest.t()
            ]
            | nil,
          host:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryHost.t()
            | nil,
          insurances:
            [
              Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryInsurance.t()
            ]
            | nil,
          no_show_indicator: boolean | nil,
          renter_id_number: String.t() | nil,
          renter_name: String.t() | nil,
          total:
            Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTotal.t()
            | nil
        }

  defstruct [
    :accommodation,
    :affiliate,
    :booking_number,
    :checkin_at,
    :checkout_at,
    :customer_service_phone_number,
    :fire_safety_act_compliance_indicator,
    :guests,
    :host,
    :insurances,
    :no_show_indicator,
    :renter_id_number,
    :renter_name,
    :total
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      accommodation:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAccommodation,
         :t},
      affiliate:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAffiliate,
         :t},
      booking_number: :string,
      checkin_at: {:integer, "unix-time"},
      checkout_at: {:integer, "unix-time"},
      customer_service_phone_number: :string,
      fire_safety_act_compliance_indicator: :boolean,
      guests: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryGuest, :t}
      ],
      host:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryHost, :t},
      insurances: [
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryInsurance,
         :t}
      ],
      no_show_indicator: :boolean,
      renter_id_number: :string,
      renter_name: :string,
      total:
        {Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryTotal, :t}
    ]
  end
end
