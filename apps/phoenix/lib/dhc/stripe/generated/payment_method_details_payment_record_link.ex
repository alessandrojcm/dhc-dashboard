defmodule Dhc.Stripe.PaymentMethodDetailsPaymentRecordLink do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsPaymentRecordLink
  """

  @type t :: %__MODULE__{country: String.t() | nil, funding_source_group: String.t() | nil}

  defstruct [:country, :funding_source_group]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [country: :string, funding_source_group: :string]
  end
end
