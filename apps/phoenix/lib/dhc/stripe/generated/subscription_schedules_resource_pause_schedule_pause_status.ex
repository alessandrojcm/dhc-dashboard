defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseStatus do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseSchedulePauseStatus
  """

  @type t :: %__MODULE__{
          error: Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleStatusError.t() | nil,
          type: String.t()
        }

  defstruct [:error, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      error: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleStatusError, :t},
      type: {:enum, ["error", "scheduled", "succeeded"]}
    ]
  end
end
