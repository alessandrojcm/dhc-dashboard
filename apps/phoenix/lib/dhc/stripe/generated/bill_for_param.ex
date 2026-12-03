defmodule Dhc.Stripe.BillForParam do
  @moduledoc """
  Provides struct and type for a BillForParam
  """

  @type t :: %__MODULE__{
          outstanding_usage_through: Dhc.Stripe.OutstandingUsageThroughParam.t() | nil,
          unused_time_from: Dhc.Stripe.UnusedTimeFromParam.t() | nil
        }

  defstruct [:outstanding_usage_through, :unused_time_from]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      outstanding_usage_through: {Dhc.Stripe.OutstandingUsageThroughParam, :t},
      unused_time_from: {Dhc.Stripe.UnusedTimeFromParam, :t}
    ]
  end
end
