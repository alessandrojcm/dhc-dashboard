defmodule Dhc.Stripe.WalletOptionsParamApiParams do
  @moduledoc """
  Provides struct and types for a WalletOptionsParamApiParams
  """

  @type t :: %__MODULE__{
          display: String.t() | nil,
          link: Dhc.Stripe.WalletOptionsParamApiParams.t() | nil
        }

  defstruct [:display, :link]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [display: {:enum, ["auto", "never"]}, link: {Dhc.Stripe.WalletOptionsParamApiParams, :t}]
  end
end
