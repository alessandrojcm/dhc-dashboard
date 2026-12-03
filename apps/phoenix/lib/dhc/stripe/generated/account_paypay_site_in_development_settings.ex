defmodule Dhc.Stripe.AccountPaypaySiteInDevelopmentSettings do
  @moduledoc """
  Provides struct and type for a AccountPaypaySiteInDevelopmentSettings
  """

  @type t :: %__MODULE__{password_provided: boolean | nil, username: String.t() | nil}

  defstruct [:password_provided, :username]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [password_provided: :boolean, username: :string]
  end
end
