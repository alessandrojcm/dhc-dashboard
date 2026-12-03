defmodule Dhc.Stripe.PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryVehicle do
  @moduledoc """
  Provides struct and type for a PaymentFlowsIndustryMetadataCarRentalDataResourceCarRentalSupplementaryVehicle
  """

  @type t :: %__MODULE__{
          make: String.t() | nil,
          model: String.t() | nil,
          odometer: integer | nil,
          type: String.t() | nil,
          vehicle_class: String.t() | nil,
          vehicle_identification_number: String.t() | nil
        }

  defstruct [:make, :model, :odometer, :type, :vehicle_class, :vehicle_identification_number]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      make: :string,
      model: :string,
      odometer: :integer,
      type:
        {:enum,
         [
           "cargo_van",
           "compact",
           "economy",
           "exotic",
           "exotic_suv",
           "fifteen_passenger_van",
           "four_wheel_drive",
           "full_size",
           "intermediate",
           "large_suv",
           "large_truck",
           "luxury",
           "medium_suv",
           "midsize",
           "mini",
           "minivan",
           "miscellaneous",
           "moped",
           "moving_van",
           "premium",
           "regular",
           "small_medium_truck",
           "small_suv",
           "special",
           "standard",
           "stretch",
           "subcompact",
           "taxi",
           "twelve_foot_truck",
           "twelve_passenger_van",
           "twenty_foot_truck",
           "twenty_four_foot_truck",
           "twenty_six_foot_truck",
           "unique"
         ]},
      vehicle_class: {:enum, ["business", "economy", "first_class", "premium_economy"]},
      vehicle_identification_number: :string
    ]
  end
end
