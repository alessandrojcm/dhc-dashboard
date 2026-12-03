defmodule Dhc.Stripe.BillingCycleAnchorParam do
  @moduledoc """
  Provides struct and types for a BillingCycleAnchorParam
  """

  @type t :: %__MODULE__{timestamp: integer | nil, type: String.t()}

  defstruct [:timestamp, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      timestamp: {:integer, "unix-time"},
      type: {:enum, ["now", "now", "now", "timestamp", "unchanged", "unchanged", "unchanged"]}
    ]
  end
end
