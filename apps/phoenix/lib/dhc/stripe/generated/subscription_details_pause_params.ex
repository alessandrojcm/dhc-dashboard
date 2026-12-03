defmodule Dhc.Stripe.SubscriptionDetailsPauseParams do
  @moduledoc """
  Provides struct and type for a SubscriptionDetailsPauseParams
  """

  @type t :: %__MODULE__{
          bill_for: Dhc.Stripe.BillForParam.t() | nil,
          invoicing_behavior: String.t() | nil,
          type: String.t() | nil
        }

  defstruct [:bill_for, :invoicing_behavior, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      bill_for: {Dhc.Stripe.BillForParam, :t},
      invoicing_behavior: {:enum, ["invoice", "pending_invoice_item"]},
      type: {:const, "subscription"}
    ]
  end
end
