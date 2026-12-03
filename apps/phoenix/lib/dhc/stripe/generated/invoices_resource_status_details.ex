defmodule Dhc.Stripe.InvoicesResourceStatusDetails do
  @moduledoc """
  Provides struct and type for a InvoicesResourceStatusDetails
  """

  @type t :: %__MODULE__{
          uncollectible: Dhc.Stripe.InvoicesResourceUncollectibleStatusDetails.t() | nil
        }

  defstruct [:uncollectible]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [uncollectible: {Dhc.Stripe.InvoicesResourceUncollectibleStatusDetails, :t}]
  end
end
