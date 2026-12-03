defmodule Dhc.Stripe.MandateBlik do
  @moduledoc """
  Provides struct and type for a MandateBlik
  """

  @type t :: %__MODULE__{expires_at: integer | nil, type: String.t()}

  defstruct [:expires_at, :type]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [expires_at: {:integer, "unix-time"}, type: {:const, "off_session"}]
  end
end
