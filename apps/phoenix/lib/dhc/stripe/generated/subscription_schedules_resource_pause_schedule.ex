defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedule do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseSchedule
  """

  @type t :: %__MODULE__{
          key: String.t(),
          pause: Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePause.t(),
          resume: Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResume.t() | nil
        }

  defstruct [:key, :pause, :resume]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      key: :string,
      pause: {Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePause, :t},
      resume: {Dhc.Stripe.SubscriptionSchedulesResourcePauseScheduleResume, :t}
    ]
  end
end
