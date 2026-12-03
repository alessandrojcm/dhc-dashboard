defmodule Dhc.Stripe.AfterExpirationParam do
  @moduledoc """
  Provides struct and type for a AfterExpirationParam
  """

  @type t :: %__MODULE__{
          customer_login: Dhc.Stripe.AfterExpirationCustomerLoginParam.t() | nil,
          type: String.t()
        }

  defstruct [:customer_login, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      customer_login: {Dhc.Stripe.AfterExpirationCustomerLoginParam, :t},
      type: {:const, "customer_login"}
    ]
  end
end
