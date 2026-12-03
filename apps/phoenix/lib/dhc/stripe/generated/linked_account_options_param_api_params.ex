defmodule Dhc.Stripe.LinkedAccountOptionsParamApiParams do
  @moduledoc """
  Provides struct and type for a LinkedAccountOptionsParamApiParams
  """

  @type t :: %__MODULE__{permissions: [String.t()] | nil, prefetch: [String.t()] | nil}

  defstruct [:permissions, :prefetch]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      permissions: [enum: ["balances", "ownership", "payment_method", "transactions"]],
      prefetch: [enum: ["balances", "ownership", "transactions"]]
    ]
  end
end
