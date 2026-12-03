defmodule Dhc.Stripe.SubscriptionsResourceStatusDetailsPublic do
  @moduledoc """
  Provides struct and type for a SubscriptionsResourceStatusDetailsPublic
  """

  @type t :: %__MODULE__{paused: Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsPublic.t()}

  defstruct [:paused]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [paused: {Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsPublic, :t}]
  end
end
