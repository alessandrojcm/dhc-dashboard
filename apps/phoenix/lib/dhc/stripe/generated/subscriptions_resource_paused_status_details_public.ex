defmodule Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsPublic do
  @moduledoc """
  Provides struct and type for a SubscriptionsResourcePausedStatusDetailsPublic
  """

  @type t :: %__MODULE__{
          subscription: Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsSubscription.t(),
          transitioned_at: integer,
          type: String.t()
        }

  defstruct [:subscription, :transitioned_at, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      subscription: {Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsSubscription, :t},
      transitioned_at: {:integer, "unix-time"},
      type: {:const, "subscription"}
    ]
  end
end
