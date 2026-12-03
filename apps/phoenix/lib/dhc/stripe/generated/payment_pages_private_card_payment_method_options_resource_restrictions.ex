defmodule Dhc.Stripe.PaymentPagesPrivateCardPaymentMethodOptionsResourceRestrictions do
  @moduledoc """
  Provides struct and type for a PaymentPagesPrivateCardPaymentMethodOptionsResourceRestrictions
  """

  @type t :: %__MODULE__{
          brands_blocked: [String.t()] | nil,
          funding_types_blocked: [String.t()] | nil
        }

  defstruct [:brands_blocked, :funding_types_blocked]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      brands_blocked: [
        enum: ["american_express", "discover_global_network", "mastercard", "visa"]
      ],
      funding_types_blocked: [enum: ["credit", "debit", "prepaid"]]
    ]
  end
end
