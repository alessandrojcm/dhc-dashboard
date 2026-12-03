defmodule Dhc.Stripe.PaymentIntentPaymentMethodOptionsBlik do
  @moduledoc """
  Provides struct and type for a PaymentIntentPaymentMethodOptionsBlik
  """

  @type t :: %__MODULE__{
          mandate_options:
            Dhc.Stripe.PaymentIntentPaymentMethodOptionsMandateOptionsBlik.t() | nil,
          setup_future_usage: String.t() | nil
        }

  defstruct [:mandate_options, :setup_future_usage]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      mandate_options: {Dhc.Stripe.PaymentIntentPaymentMethodOptionsMandateOptionsBlik, :t},
      setup_future_usage: {:enum, ["none", "off_session"]}
    ]
  end
end
