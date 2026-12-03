defmodule Dhc.Repo.Migrations.AddUserProfileInactivityReason do
  @moduledoc """
  The Inactivity Reason projection beside `user_profiles.is_active`: why an
  inactive Member has no club access (`cancelled`, `payment_failed` or
  `unknown`). Only the Stripe sync writes it, and it is null while the Member
  is active. Existing inactive Members stay null until the one-off sync
  backfill; reads treat that null as unknown.
  """

  use Ecto.Migration

  def change do
    alter table(:user_profiles) do
      add :inactivity_reason, :text
    end

    create(
      constraint(:user_profiles, :user_profiles_inactivity_reason_check,
        check: "inactivity_reason IN ('cancelled', 'payment_failed', 'unknown')"
      )
    )
  end
end
