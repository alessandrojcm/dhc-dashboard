defmodule Dhc.Stripe.SetupIntentPaymentMethodOptionsBlik do
  @moduledoc """
  Provides struct and type for a SetupIntentPaymentMethodOptionsBlik
  """

  @type t :: %__MODULE__{
          mandate_options: Dhc.Stripe.SetupIntentPaymentMethodOptionsMandateOptionsBlik.t() | nil
        }

  defstruct [:mandate_options]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [mandate_options: {Dhc.Stripe.SetupIntentPaymentMethodOptionsMandateOptionsBlik, :t}]
  end
end
