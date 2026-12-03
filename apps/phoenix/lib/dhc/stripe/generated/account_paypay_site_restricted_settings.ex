defmodule Dhc.Stripe.AccountPaypaySiteRestrictedSettings do
  @moduledoc """
  Provides struct and type for a AccountPaypaySiteRestrictedSettings
  """

  @type t :: %__MODULE__{payment_flow_file: String.t() | nil}

  defstruct [:payment_flow_file]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [payment_flow_file: :string]
  end
end
