defmodule Dhc.Stripe.SubscriptionsResourceTrialSettingsEndBehavior do
  @moduledoc """
  Provides struct and type for a SubscriptionsResourceTrialSettingsEndBehavior
  """

  @type t :: %__MODULE__{
          billing_cycle_anchor: String.t() | nil,
          missing_payment_method: String.t()
        }

  defstruct [:billing_cycle_anchor, :missing_payment_method]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      billing_cycle_anchor: {:enum, ["now", "unchanged"]},
      missing_payment_method: {:enum, ["cancel", "create_invoice", "pause"]}
    ]
  end
end
