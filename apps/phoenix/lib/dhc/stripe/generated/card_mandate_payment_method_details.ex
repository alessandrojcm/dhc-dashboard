defmodule Dhc.Stripe.CardMandatePaymentMethodDetails do
  @moduledoc """
  Provides struct and type for a CardMandatePaymentMethodDetails
  """

  @type t :: %__MODULE__{india: Dhc.Stripe.CardMandatePaymentMethodDetailsIndia.t() | nil}

  defstruct [:india]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [india: {Dhc.Stripe.CardMandatePaymentMethodDetailsIndia, :t}]
  end
end
