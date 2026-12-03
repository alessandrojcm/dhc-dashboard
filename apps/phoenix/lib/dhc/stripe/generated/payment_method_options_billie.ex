defmodule Dhc.Stripe.PaymentMethodOptionsBillie do
  @moduledoc """
  Provides struct and type for a PaymentMethodOptionsBillie
  """

  @type t :: %__MODULE__{
          capture_method: String.t() | nil,
          company_details:
            Dhc.Stripe.PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetails.t()
            | nil,
          reference: String.t() | nil
        }

  defstruct [:capture_method, :company_details, :reference]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      capture_method: {:const, "manual"},
      company_details:
        {Dhc.Stripe.PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetails,
         :t},
      reference: :string
    ]
  end
end
