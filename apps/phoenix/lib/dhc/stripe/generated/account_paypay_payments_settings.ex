defmodule Dhc.Stripe.AccountPaypayPaymentsSettings do
  @moduledoc """
  Provides struct and type for a AccountPaypayPaymentsSettings
  """

  @type t :: %__MODULE__{
          additional_files: [String.t()] | nil,
          goods_type: String.t() | nil,
          site: Dhc.Stripe.AccountPaypaySiteSettings.t() | nil
        }

  defstruct [:additional_files, :goods_type, :site]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      additional_files: [:string],
      goods_type: {:enum, ["digital_content", "other"]},
      site: {Dhc.Stripe.AccountPaypaySiteSettings, :t}
    ]
  end
end
