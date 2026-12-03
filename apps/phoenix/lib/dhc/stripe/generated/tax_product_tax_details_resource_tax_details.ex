defmodule Dhc.Stripe.TaxProductTaxDetailsResourceTaxDetails do
  @moduledoc """
  Provides struct and type for a TaxProductTaxDetailsResourceTaxDetails
  """

  @type t :: %__MODULE__{performance_location: String.t() | nil, tax_code: String.t() | nil}

  defstruct [:performance_location, :tax_code]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [performance_location: :string, tax_code: :string]
  end
end
