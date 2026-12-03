defmodule Dhc.Stripe.NameCollectionApiParams do
  @moduledoc """
  Provides struct and type for a NameCollectionApiParams
  """

  @type t :: %__MODULE__{
          business: Dhc.Stripe.NameCollectionBusinessApiParams.t() | nil,
          individual: Dhc.Stripe.NameCollectionIndividualApiParams.t() | nil
        }

  defstruct [:business, :individual]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      business: {Dhc.Stripe.NameCollectionBusinessApiParams, :t},
      individual: {Dhc.Stripe.NameCollectionIndividualApiParams, :t}
    ]
  end
end
