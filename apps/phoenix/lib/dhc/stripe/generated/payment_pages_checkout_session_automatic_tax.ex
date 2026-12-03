defmodule Dhc.Stripe.PaymentPagesCheckoutSessionAutomaticTax do
  @moduledoc """
  Provides struct and type for a PaymentPagesCheckoutSessionAutomaticTax
  """

  @type t :: %__MODULE__{
          address_collection_precision: String.t() | nil,
          enabled: boolean,
          liability: Dhc.Stripe.ConnectAccountReference.t() | nil,
          provider: String.t() | nil,
          status: String.t() | nil
        }

  defstruct [:address_collection_precision, :enabled, :liability, :provider, :status]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      address_collection_precision: {:enum, ["full", "minimal"]},
      enabled: :boolean,
      liability: {Dhc.Stripe.ConnectAccountReference, :t},
      provider: :string,
      status: {:enum, ["complete", "failed", "requires_location_inputs"]}
    ]
  end
end
