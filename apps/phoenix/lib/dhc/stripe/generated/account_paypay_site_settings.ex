defmodule Dhc.Stripe.AccountPaypaySiteSettings do
  @moduledoc """
  Provides struct and type for a AccountPaypaySiteSettings
  """

  @type t :: %__MODULE__{
          accessible: map | nil,
          in_development: Dhc.Stripe.AccountPaypaySiteInDevelopmentSettings.t() | nil,
          restricted: Dhc.Stripe.AccountPaypaySiteRestrictedSettings.t() | nil,
          type: String.t() | nil
        }

  defstruct [:accessible, :in_development, :restricted, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      accessible: :map,
      in_development: {Dhc.Stripe.AccountPaypaySiteInDevelopmentSettings, :t},
      restricted: {Dhc.Stripe.AccountPaypaySiteRestrictedSettings, :t},
      type: {:enum, ["accessible", "in_development", "restricted"]}
    ]
  end
end
