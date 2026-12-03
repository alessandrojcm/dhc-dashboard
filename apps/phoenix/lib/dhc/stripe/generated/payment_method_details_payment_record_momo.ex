defmodule Dhc.Stripe.PaymentMethodDetailsPaymentRecordMomo do
  @moduledoc """
  Provides struct and type for a PaymentMethodDetailsPaymentRecordMomo
  """

  @type t :: %__MODULE__{fingerprint: String.t() | nil, mandate: String.t() | nil}

  defstruct [:fingerprint, :mandate]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [fingerprint: :string, mandate: :string]
  end
end
