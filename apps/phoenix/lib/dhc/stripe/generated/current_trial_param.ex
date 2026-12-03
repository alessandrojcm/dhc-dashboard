defmodule Dhc.Stripe.CurrentTrialParam do
  @moduledoc """
  Provides struct and types for a CurrentTrialParam
  """

  @type t :: %__MODULE__{trial_offer: String.t()}

  defstruct [:trial_offer]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [trial_offer: :string]
  end
end
