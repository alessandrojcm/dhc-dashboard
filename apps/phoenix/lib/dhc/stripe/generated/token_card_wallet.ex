defmodule Dhc.Stripe.TokenCardWallet do
  @moduledoc """
  Provides struct and type for a TokenCardWallet
  """

  @type t :: %__MODULE__{
          apple_pay: Dhc.Stripe.TokenCardWalletApplePay.t() | nil,
          type: String.t()
        }

  defstruct [:apple_pay, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [apple_pay: {Dhc.Stripe.TokenCardWalletApplePay, :t}, type: {:enum, ["apple_pay", "link"]}]
  end
end
