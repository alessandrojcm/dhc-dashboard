defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAccommodation do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataLodgingDataResourceLodgingSupplementaryAccommodation
  """

  @type t :: %__MODULE__{
          accommodation_type: String.t() | nil,
          bed_type: String.t() | nil,
          daily_rate_amount: integer | nil,
          nights: integer | nil,
          number_of_rooms: integer | nil,
          rate_type: String.t() | nil,
          smoking_indicator: boolean | nil
        }

  defstruct [
    :accommodation_type,
    :bed_type,
    :daily_rate_amount,
    :nights,
    :number_of_rooms,
    :rate_type,
    :smoking_indicator
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      accommodation_type:
        {:enum,
         ["apartment", "cabana", "house", "penthouse", "room", "standard", "suite", "villa"]},
      bed_type: :string,
      daily_rate_amount: :integer,
      nights: :integer,
      number_of_rooms: :integer,
      rate_type: :string,
      smoking_indicator: :boolean
    ]
  end
end
