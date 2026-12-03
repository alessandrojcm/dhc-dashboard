defmodule Dhc.Stripe.PortalSubscriptionPause do
  @moduledoc """
  Provides struct and type for a PortalSubscriptionPause
  """

  @type t :: %__MODULE__{
          duration: Dhc.Stripe.PortalSubscriptionPauseDuration.t(),
          enabled: boolean
        }

  defstruct [:duration, :enabled]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [duration: {Dhc.Stripe.PortalSubscriptionPauseDuration, :t}, enabled: :boolean]
  end
end
