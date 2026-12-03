defmodule Dhc.Stripe.SubscriptionsResourcePausedStatusDetailsSubscription do
  @moduledoc """
  Provides struct and type for a SubscriptionsResourcePausedStatusDetailsSubscription
  """

  @type t :: %__MODULE__{type: String.t()}

  defstruct [:type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      type:
        {:enum,
         [
           "final_payment_failure",
           "first_payment_failure",
           "pause_requested",
           "system",
           "trial_end_without_payment_method"
         ]}
    ]
  end
end
