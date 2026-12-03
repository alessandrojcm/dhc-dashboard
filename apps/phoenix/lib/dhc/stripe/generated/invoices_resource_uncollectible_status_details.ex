defmodule Dhc.Stripe.InvoicesResourceUncollectibleStatusDetails do
  @moduledoc """
  Provides struct and type for a InvoicesResourceUncollectibleStatusDetails
  """

  @type t :: %__MODULE__{reason: String.t() | nil}

  defstruct [:reason]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      reason:
        {:enum,
         [
           "max_payment_attempts",
           "payment_not_received",
           "subscription_canceled",
           "subscription_paused",
           "user_forgiven"
         ]}
    ]
  end
end
