defmodule Dhc.BeginnersWorkshops.OfferPronouns do
  @moduledoc """
  A Beginners' Workshop's optional offer restriction: the pronoun sets whose
  people its automatic Batches may contact (for example `["she", "they"]`
  for an International Women's Day workshop). Empty means everyone.

  Pronouns on the Waitlist are free text written between slashes
  (`she/her`, `she/they`). A person matches when any word of theirs is a
  form of a chosen set, so `she/they` matches both `she` and `they`, and
  `her/hers` matches `she`. People who left pronouns blank never match a
  restricted workshop.

  Only `BatchProposal` applies the restriction: Fast-track and Re-offer are
  staff decisions and may place anyone.
  """

  @forms %{
    "she" => ~w(she her hers herself),
    "he" => ~w(he him his himself),
    "they" => ~w(they them their theirs themself themselves)
  }

  @values ~w(she he they)

  @doc "Every pronoun set a workshop may offer to, in display order."
  @spec values() :: [String.t()]
  def values, do: @values

  @doc "The chosen sets in display order, without repeats."
  @spec normalize([String.t()]) :: [String.t()]
  def normalize(sets) when is_list(sets), do: Enum.filter(@values, &(&1 in sets))

  @doc "Every pronoun word that matches one of `sets`."
  @spec forms([String.t()]) :: [String.t()]
  def forms(sets) when is_list(sets), do: Enum.flat_map(sets, &Map.get(@forms, &1, []))
end
