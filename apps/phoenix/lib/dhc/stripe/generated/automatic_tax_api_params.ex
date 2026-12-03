defmodule Dhc.Stripe.AutomaticTaxApiParams do
  @moduledoc """
  Provides struct and type for a AutomaticTaxApiParams
  """

  @type t :: %__MODULE__{
          address_collection_precision: String.t() | nil,
          enabled: boolean,
          liability: Dhc.Stripe.Param.t() | nil
        }

  defstruct [:address_collection_precision, :enabled, :liability]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      address_collection_precision: {:enum, ["full", "minimal"]},
      enabled: :boolean,
      liability: {Dhc.Stripe.Param, :t}
    ]
  end
end
