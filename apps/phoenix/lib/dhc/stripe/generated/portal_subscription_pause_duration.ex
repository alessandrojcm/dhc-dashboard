defmodule Dhc.Stripe.PortalSubscriptionPauseDuration do
  @moduledoc """
  Provides struct and type for a PortalSubscriptionPauseDuration
  """

  @type t :: %__MODULE__{
          interval_options: [Dhc.Stripe.PortalSubscriptionPauseIntervalOption.t()],
          type: String.t()
        }

  defstruct [:interval_options, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      interval_options: [{Dhc.Stripe.PortalSubscriptionPauseIntervalOption, :t}],
      type: {:enum, ["indefinite", "interval_options"]}
    ]
  end
end
