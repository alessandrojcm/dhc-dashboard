defmodule Dhc.Repo.Migrations.AddCalendarSettlementAndWaitlistIndexes do
  use Ecto.Migration

  def change do
    # The revision a finished event was last reconciled at. The repair pass
    # skips it until the revision moves again.
    alter table(:workshop_calendar_events) do
      add :settled_revision, :integer
    end

    # One row per shared training calendar: who may run a pass, and until when.
    create table(:training_calendar_leases, primary_key: false) do
      add :calendar_id, :text, primary_key: true
      add :token, :uuid, null: false
      add :leased_until, :timestamptz, null: false
    end

    # The retention sweep and Waitlist reads look both up by person.
    create index(:invitations, [:waitlist_id])

    create index(:beginners_workshop_intakes, [:waitlist_id],
             name: :beginners_workshop_intakes_waitlist_id_all_states_index
           )
  end
end
