defmodule Dhc.Stripe.PaymentMethodDetailsCardWalletLink do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsCardWalletLink
  """

  @type t :: %__MODULE__{
          funding_source_group: String.t() | nil,
          funding_sources: [Dhc.Stripe.PaymentMethodDetailsLinkFundingSource.t()] | nil
        }

  defstruct [:funding_source_group, :funding_sources]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      funding_source_group: :string,
      funding_sources: [{Dhc.Stripe.PaymentMethodDetailsLinkFundingSource, :t}]
    ]
  end
end
