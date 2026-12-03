defmodule Dhc.Stripe.ProductMarketingFeature do
  @moduledoc """
  Provides struct and type for a ProductMarketingFeature
  """

  @type t :: %__MODULE__{loss_message: String.t() | nil, name: String.t() | nil}

  defstruct [:loss_message, :name]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [loss_message: :string, name: :string]
  end
end
