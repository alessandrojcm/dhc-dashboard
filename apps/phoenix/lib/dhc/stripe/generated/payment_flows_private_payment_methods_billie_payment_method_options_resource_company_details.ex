defmodule Dhc.Stripe.PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetails do
  @moduledoc """
  Provides struct and type for a PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetails
  """

  @type t :: %__MODULE__{
          registered_address:
            Dhc.Stripe.PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetailsResourceCompanyDetailsRegisteredAddress.t()
            | nil,
          registered_name: String.t() | nil,
          registration_number: String.t() | nil,
          registration_type: String.t() | nil,
          vat: String.t() | nil
        }

  defstruct [
    :registered_address,
    :registered_name,
    :registration_number,
    :registration_type,
    :vat
  ]

  @doc false
  @spec __fields__(atom) :: keyword
  def __fields__(type \\ :t)

  def __fields__(:t) do
    [
      registered_address:
        {Dhc.Stripe.PaymentFlowsPrivatePaymentMethodsBilliePaymentMethodOptionsResourceCompanyDetailsResourceCompanyDetailsRegisteredAddress,
         :t},
      registered_name: :string,
      registration_number: :string,
      registration_type:
        {:enum,
         [
           "ch_ein",
           "de_hrb",
           "dk_cvr",
           "es_cif",
           "fi_tunnus",
           "fr_siren",
           "fr_siret",
           "it_rea",
           "nl_kvk",
           "no_org_number",
           "no_pno",
           "se_org_number",
           "se_pno",
           "uk_crn"
         ]},
      vat: :string
    ]
  end
end
