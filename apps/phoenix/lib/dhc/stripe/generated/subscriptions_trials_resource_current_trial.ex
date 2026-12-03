defmodule Dhc.Stripe.SubscriptionsTrialsResourceCurrentTrial do
  @moduledoc """
  Provides struct and type for a SubscriptionsTrialsResourceCurrentTrial
  """

  @type t :: %__MODULE__{end_date: integer, start_date: integer, trial_offer: String.t()}

  defstruct [:end_date, :start_date, :trial_offer]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [end_date: {:integer, "unix-time"}, start_date: {:integer, "unix-time"}, trial_offer: :string]
  end
end
