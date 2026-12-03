defmodule Dhc.Stripe.CardMandatePaymentMethodDetailsIndia do
  @moduledoc """
  Provides struct and type for a CardMandatePaymentMethodDetailsIndia
  """

  @type t :: %__MODULE__{inactive_reason: String.t() | nil}

  defstruct [:inactive_reason]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      inactive_reason:
        {:enum,
         [
           "canceled",
           "card_not_supported",
           "currency_not_supported",
           "expired",
           "issuer_not_supported",
           "processing_error",
           "undetermined"
         ]}
    ]
  end
end
