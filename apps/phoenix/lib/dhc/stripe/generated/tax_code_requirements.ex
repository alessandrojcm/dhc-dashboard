defmodule Dhc.Stripe.TaxCodeRequirements do
  @moduledoc """
  Provides struct and type for a TaxCodeRequirements
  """

  @type t :: %__MODULE__{performance_location: String.t()}

  defstruct [:performance_location]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [performance_location: {:enum, ["optional", "required"]}]
  end
end
