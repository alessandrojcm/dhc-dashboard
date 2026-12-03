defmodule Dhc.Stripe.SubscriptionPaymentMethodOptionsMandateOptionsBlik do
  @moduledoc """
  Provides struct and type for a SubscriptionPaymentMethodOptionsMandateOptionsBlik
  """

  @type t :: %__MODULE__{expires_at: integer | nil}

  defstruct [:expires_at]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [expires_at: {:integer, "unix-time"}]
  end
end
