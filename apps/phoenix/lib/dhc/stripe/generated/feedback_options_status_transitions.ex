defmodule Dhc.Stripe.FeedbackOptionsStatusTransitions do
  @moduledoc """
  Provides struct and type for a FeedbackOptionsStatusTransitions
  """

  @type t :: %__MODULE__{deactivated_at: integer | nil}

  defstruct [:deactivated_at]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [deactivated_at: {:integer, "unix-time"}]
  end
end
