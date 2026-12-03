defmodule Dhc.Stripe.PaymentMethodDetailsLink do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsLink
  """

  @type t :: %__MODULE__{
          country: String.t() | nil,
          funding_source_group: String.t() | nil,
          funding_sources: [Dhc.Stripe.PaymentMethodDetailsLinkFundingSource.t()] | nil
        }

  defstruct [:country, :funding_source_group, :funding_sources]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      country: :string,
      funding_source_group: :string,
      funding_sources: [{Dhc.Stripe.PaymentMethodDetailsLinkFundingSource, :t}]
    ]
  end
end
