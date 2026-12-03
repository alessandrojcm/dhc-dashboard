defmodule Dhc.Stripe.OutstandingUsageThroughParam do
  @moduledoc """
  Provides struct and type for a OutstandingUsageThroughParam
  """

  @type t :: %__MODULE__{type: String.t()}

  defstruct [:type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [type: {:enum, ["none", "now"]}]
  end
end
