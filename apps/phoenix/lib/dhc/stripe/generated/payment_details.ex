defmodule Dhc.Stripe.PaymentDetails do
  @moduledoc """
  Provides struct and types for a PaymentDetails
  """

  @type t :: %__MODULE__{
          car_rental_data: String.t() | [map] | nil,
          customer_reference: String.t() | nil,
          lodging_data: String.t() | [map] | nil,
          order_reference: String.t() | nil
        }

  defstruct [:car_rental_data, :customer_reference, :lodging_data, :order_reference]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      car_rental_data: {:union, [{:const, ""}, [:map]]},
      customer_reference: {:union, [:string, const: ""]},
      lodging_data: {:union, [{:const, ""}, [:map]]},
      order_reference: {:union, [:string, const: ""]}
    ]
  end
end
