defmodule Dhc.Stripe.PaymentMethodDetailsLinkFundingSource do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsLinkFundingSource
  """

  @type t :: %__MODULE__{
          card: Dhc.Stripe.PaymentMethodDetailsLinkFundingSourceCard.t(),
          type: String.t()
        }

  defstruct [:card, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [card: {Dhc.Stripe.PaymentMethodDetailsLinkFundingSourceCard, :t}, type: {:const, "card"}]
  end
end
