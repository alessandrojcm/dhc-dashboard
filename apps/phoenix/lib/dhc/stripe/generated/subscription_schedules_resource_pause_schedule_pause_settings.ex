defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseSettings do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseSchedulePauseSettings
  """

  @type t :: %__MODULE__{
          bill_for: Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleBillFor.t(),
          invoicing_behavior: String.t(),
          type: String.t()
        }

  defstruct [:bill_for, :invoicing_behavior, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      bill_for: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleBillFor, :t},
      invoicing_behavior: {:enum, ["invoice", "pending_invoice_item"]},
      type: {:const, "subscription"}
    ]
  end
end
