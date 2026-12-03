defmodule Dhc.Stripe.SubscriptionPaymentMethodOptionsBillie do
  @moduledoc """
  Provides struct and type for a SubscriptionPaymentMethodOptionsBillie
  """

  @type t :: %__MODULE__{
          company_details:
            Dhc.Stripe.SubscriptionPaymentMethodOptionsBillieCompanyDetails.t() | nil
        }

  defstruct [:company_details]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [company_details: {Dhc.Stripe.SubscriptionPaymentMethodOptionsBillieCompanyDetails, :t}]
  end
end
