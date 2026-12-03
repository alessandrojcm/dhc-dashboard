defmodule Dhc.Stripe.PaymentIntentPaymentMethodOptionsMandateOptionsParam do
  @moduledoc """
  Provides struct and types for a PaymentIntentPaymentMethodOptionsMandateOptionsParam
  """

  @type t :: %__MODULE__{
          amount: integer | String.t() | nil,
          amount_type: String.t() | nil,
          custom_mandate_url: String.t() | nil,
          end_date: String.t() | nil,
          expires_at: integer | nil,
          interval_description: String.t() | nil,
          payment_schedule: String.t() | nil,
          payments_per_period: integer | String.t() | nil,
          purpose: String.t() | nil,
          transaction_type: String.t() | nil
        }

  defstruct [
    :amount,
    :amount_type,
    :custom_mandate_url,
    :end_date,
    :expires_at,
    :interval_description,
    :payment_schedule,
    :payments_per_period,
    :purpose,
    :transaction_type
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      amount: {:union, [:integer, const: ""]},
      amount_type: {:enum, ["", "fixed", "maximum"]},
      custom_mandate_url: {:union, [:string, const: ""]},
      end_date: {:union, [:string, const: ""]},
      expires_at: {:integer, "unix-time"},
      interval_description: :string,
      payment_schedule:
        {:enum,
         [
           "",
           "",
           "",
           "adhoc",
           "adhoc",
           "adhoc",
           "annual",
           "annual",
           "annual",
           "combined",
           "combined",
           "combined",
           "daily",
           "daily",
           "daily",
           "fortnightly",
           "fortnightly",
           "fortnightly",
           "interval",
           "interval",
           "interval",
           "monthly",
           "monthly",
           "monthly",
           "quarterly",
           "quarterly",
           "quarterly",
           "semi_annual",
           "semi_annual",
           "semi_annual",
           "sporadic",
           "sporadic",
           "sporadic",
           "weekly",
           "weekly",
           "weekly"
         ]},
      payments_per_period: {:union, [:integer, const: ""]},
      purpose:
        {:enum,
         [
           "",
           "dependant_support",
           "government",
           "loan",
           "mortgage",
           "other",
           "pension",
           "personal",
           "retail",
           "salary",
           "tax",
           "utility"
         ]},
      transaction_type: {:enum, ["business", "personal"]}
    ]
  end
end
