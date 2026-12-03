defmodule Dhc.Stripe.UnusedTimeFromParam do
  @moduledoc """
  Provides struct and type for a UnusedTimeFromParam
  """

  @type t :: %__MODULE__{type: String.t()}

  defstruct [:type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [type: {:enum, ["item_current_period_start", "none", "now"]}]
  end
end
