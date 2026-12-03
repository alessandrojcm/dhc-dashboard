defmodule Dhc.Stripe.PortalAfterExpiration do
  @moduledoc """
  Provides struct and type for a PortalAfterExpiration
  """

  @type t :: %__MODULE__{
          customer_login: Dhc.Stripe.PortalAfterExpirationCustomerLogin.t() | nil,
          type: String.t()
        }

  defstruct [:customer_login, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      customer_login: {Dhc.Stripe.PortalAfterExpirationCustomerLogin, :t},
      type: {:const, "customer_login"}
    ]
  end
end
