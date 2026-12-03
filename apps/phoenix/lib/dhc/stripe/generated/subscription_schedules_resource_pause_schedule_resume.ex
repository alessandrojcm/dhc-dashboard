defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResume do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseScheduleResume
  """

  @type t :: %__MODULE__{
          resume_at: integer,
          settings: Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResumeSettings.t(),
          status: Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResumeStatus.t()
        }

  defstruct [:resume_at, :settings, :status]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      resume_at: {:integer, "unix-time"},
      settings: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResumeSettings, :t},
      status: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResumeStatus, :t}
    ]
  end
end
