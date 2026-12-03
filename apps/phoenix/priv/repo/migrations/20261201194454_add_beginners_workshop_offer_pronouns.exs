defmodule Dhc.Repo.Migrations.AddBeginnersWorkshopOfferPronouns do
  @moduledoc """
  A Beginners' Workshop may limit its automatic offers to people whose
  Waitlist pronouns include one of a few pronoun sets (for example an
  International Women's Day workshop). Empty means everyone, which is what
  every existing workshop keeps.
  """

  use Ecto.Migration

  def change do
    alter table(:beginners_workshops) do
      add :offer_pronouns, {:array, :text}, null: false, default: []
    end

    create(
      constraint(:beginners_workshops, :beginners_workshops_offer_pronouns_check,
        check: "offer_pronouns <@ ARRAY['she', 'he', 'they']::text[]"
      )
    )
  end
end
