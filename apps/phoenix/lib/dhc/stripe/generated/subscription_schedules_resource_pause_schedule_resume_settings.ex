defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResumeSettings do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseScheduleResumeSettings
  """

  @type t :: %__MODULE__{
          billing_cycle_anchor: String.t(),
          payment_behavior: String.t(),
          proration_behavior: String.t()
        }

  defstruct [:billing_cycle_anchor, :payment_behavior, :proration_behavior]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      billing_cycle_anchor: {:enum, ["resume_at", "unchanged"]},
      payment_behavior: {:enum, ["resume_on_payment_attempt", "resume_on_payment_success"]},
      proration_behavior: {:enum, ["always_invoice", "create_prorations", "none"]}
    ]
  end
end
