defmodule Dhc.Stripe.BillingFeedbackOption do
  @moduledoc """
  Provides struct and type for a BillingFeedbackOption
  """

  @type t :: %__MODULE__{
          description: String.t(),
          id: String.t(),
          livemode: boolean,
          object: String.t(),
          status: String.t(),
          status_transitions: Dhc.Stripe.FeedbackOptionsStatusTransitions.t()
        }

  defstruct [:description, :id, :livemode, :object, :status, :status_transitions]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      description: :string,
      id: :string,
      livemode: :boolean,
      object: {:const, "billing.feedback_option"},
      status: {:enum, ["active", "inactive"]},
      status_transitions: {Dhc.Stripe.FeedbackOptionsStatusTransitions, :t}
    ]
  end
end
