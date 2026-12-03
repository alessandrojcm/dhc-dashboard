defmodule Dhc.Stripe.DisputeAppealCard do
  @moduledoc """
  Provides struct and type for a DisputeAppealCard
  """

  @type t :: %__MODULE__{
          reason_for_filing: String.t() | nil,
          supporting_files: [String.t()] | nil
        }

  defstruct [:reason_for_filing, :supporting_files]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [reason_for_filing: :string, supporting_files: [:string]]
  end
end
