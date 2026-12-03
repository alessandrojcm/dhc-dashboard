defmodule Dhc.Stripe.DisputeAppeal do
  @moduledoc """
  Provides struct and type for a DisputeAppeal
  """

  @type t :: %__MODULE__{card: Dhc.Stripe.DisputeAppealCard.t() | nil}

  defstruct [:card]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [card: {Dhc.Stripe.DisputeAppealCard, :t}]
  end
end
