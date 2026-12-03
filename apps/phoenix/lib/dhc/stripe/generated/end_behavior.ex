defmodule Dhc.Stripe.EndBehavior do
  @moduledoc """
  Provides struct and types for a EndBehavior
  """

  @type t :: %__MODULE__{
          billing_cycle_anchor: String.t() | nil,
          missing_payment_method: String.t() | nil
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
