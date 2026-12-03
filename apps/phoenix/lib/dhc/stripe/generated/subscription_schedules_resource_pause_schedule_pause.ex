defmodule Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePause do
  @moduledoc """
  Provides struct and type for a SubscriptionSchedulesResourcePauseSchedulePause
  """

  @type t :: %__MODULE__{
          pause_at: integer,
          settings: Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseSettings.t() | nil,
          status: Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseStatus.t()
        }

  defstruct [:pause_at, :settings, :status]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      pause_at: {:integer, "unix-time"},
      settings: {Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseSettings, :t},
      status: {Dhc.Stripe.SubscriptionSchedulesResourcePauseSchedulePauseStatus, :t}
    ]
  end
end
