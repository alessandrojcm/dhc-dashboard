defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleBillFor do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseScheduleBillFor
  """

  @type t :: %__MODULE__{
          outstanding_usage_through:
            Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleOutstandingUsageThrough.t(),
          unused_time_from:
            Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleUnusedTimeFrom.t()
        }

  defstruct [:outstanding_usage_through, :unused_time_from]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      outstanding_usage_through:
        {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleOutstandingUsageThrough, :t},
      unused_time_from: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleUnusedTimeFrom, :t}
    ]
  end
end
