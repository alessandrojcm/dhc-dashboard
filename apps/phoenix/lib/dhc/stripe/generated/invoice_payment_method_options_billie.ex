defmodule Dhc.Stripe.InvoicePaymentMethodOptionsBillie do
  @moduledoc """
  Provides struct and type for a InvoicePaymentMethodOptionsBillie
  """

  @type t :: %__MODULE__{
          company_details: Dhc.Stripe.InvoicePaymentMethodOptionsBillieCompanyDetails.t() | nil,
          reference: String.t() | nil
        }

  defstruct [:company_details, :reference]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      company_details: {Dhc.Stripe.InvoicePaymentMethodOptionsBillieCompanyDetails, :t},
      reference: :string
    ]
  end
end
