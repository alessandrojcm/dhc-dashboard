defmodule Dhc.UserProfiles.UserProfile do
  @moduledoc false

  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id
  @type t :: %__MODULE__{}
  schema "user_profiles" do
    field :principal_id, Ecto.UUID
    field :first_name, :string
    field :last_name, :string
    field :is_active, :boolean, default: true
    # Written only together with `is_active`, by `Dhc.Auth.apply_member_access/3`.
    field :inactivity_reason, Ecto.Enum, values: [:cancelled, :payment_failed, :unknown]
    field :medical_conditions, :string
    field :date_of_birth, :date
    field :gender, :string
    field :pronouns, :string
    field :phone_number, :string
    field :social_media_consent, :string
    field :customer_id, :string
    field :waitlist_id, Ecto.UUID

    timestamps(inserted_at: :created_at, type: :utc_datetime)
  end

  @waitlist_intake_required [
    :first_name,
    :last_name,
    :is_active,
    :date_of_birth,
    :gender,
    :phone_number,
    :social_media_consent,
    :waitlist_id
  ]

  @doc false
  # `require_gender: false` is the spreadsheet import's exception
  # (`Dhc.Waitlist.Import`): the sheet has no gender, so none is stored.
  def waitlist_intake_changeset(profile, attrs, opts \\ []) do
    required =
      if Keyword.get(opts, :require_gender, true),
        do: @waitlist_intake_required,
        else: List.delete(@waitlist_intake_required, :gender)

    profile
    |> cast(attrs, [
      :first_name,
      :last_name,
      :is_active,
      :medical_conditions,
      :date_of_birth,
      :gender,
      :pronouns,
      :phone_number,
      :social_media_consent,
      :waitlist_id
    ])
    |> validate_required(required)
    |> validate_inclusion(:gender, [
      "man (cis)",
      "woman (cis)",
      "non-binary",
      "man (trans)",
      "woman (trans)",
      "other"
    ])
    |> validate_inclusion(:social_media_consent, [
      "no",
      "yes_recognizable",
      "yes_unrecognizable"
    ])
  end

  @doc false
  def member_profile_changeset(profile, attrs) do
    profile
    |> cast(attrs, [
      :first_name,
      :last_name,
      :medical_conditions,
      :date_of_birth,
      :gender,
      :pronouns,
      :phone_number,
      :social_media_consent
    ])
    |> validate_required([:first_name, :last_name], message: "can't be blank")
    |> validate_length(:first_name, min: 1)
    |> validate_length(:last_name, min: 1)
    |> validate_inclusion(:social_media_consent, [
      "no",
      "yes_recognizable",
      "yes_unrecognizable"
    ])
  end
end
