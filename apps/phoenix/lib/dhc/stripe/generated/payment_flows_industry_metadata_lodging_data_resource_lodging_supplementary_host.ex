defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryHost do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryHost
  """

  @type t :: %__MODULE__{
          address: Dhc.Stripe.Address.t() | nil,
          country_of_domicile: String.t() | nil,
          host_reference: String.t() | nil,
          host_type: String.t() | nil,
          name: String.t() | nil,
          number_of_reservations: integer | nil,
          property_phone_number: String.t() | nil,
          registered_at: integer | nil
        }

  defstruct [
    :address,
    :country_of_domicile,
    :host_reference,
    :host_type,
    :name,
    :number_of_reservations,
    :property_phone_number,
    :registered_at
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      address: {Dhc.Stripe.Address, :t},
      country_of_domicile: :string,
      host_reference: :string,
      host_type: {:enum, ["hostel", "hotel", "owner", "rental_agency"]},
      name: :string,
      number_of_reservations: :integer,
      property_phone_number: :string,
      registered_at: {:integer, "unix-time"}
    ]
  end
end
