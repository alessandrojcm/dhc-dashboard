defmodule Dhc.BeginnersWorkshops.BatchProposalTest do
  use Dhc.DataCase, async: true

  import Dhc.BeginnersWorkshopFixtures

  alias Dhc.BeginnersWorkshops
  alias Dhc.BeginnersWorkshops.Clock

  setup do
    coordinator = staff_fixture("beginners_coordinator")
    workshop = scheduled_fixture(coordinator)
    other = scheduled_fixture(coordinator, %{"date" => "2026-11-21"})
    %{workshop: workshop, other: other}
  end

  for state <-
        ~w(contacted paid declined lapsed returned deferred withdrawn no_show attended cancelled_refunded) do
    @state state
    test "a #{@state} Intake excludes this workshop only, unless it is still open",
         %{workshop: workshop, other: other} do
      [previous, next] = waiting_people_fixture(2)
      {intake, _token} = intake_fixture!(workshop.id, previous)
      force_intake_state!(intake.id, @state)

      assert Enum.map(batch_proposal(workshop, 1), & &1.waitlist_id) == [next.id]

      expected = if @state in ~w(contacted paid), do: [next.id], else: [previous.id, next.id]
      assert Enum.map(batch_proposal(other, 2), & &1.waitlist_id) == expected
    end
  end

  test "an Intake lapsed by the cutoff stays excluded after the person returns to waiting",
       %{workshop: workshop, other: other} do
    person = waiting_person_fixture(~U[2025-01-01 12:00:00Z])
    {_intake, _token} = intake_fixture!(workshop.id, person)
    cutoff = ~U[2026-11-11 18:30:00Z]

    assert {:ok, %{lapsed: 1}} =
             BeginnersWorkshops.execute(:system, {:pass_payment_cutoff, workshop.id},
               clock: Clock.fixed(cutoff)
             )

    assert {:ok, _} = Dhc.Waitlist.restore(person.id, now: DateTime.add(cutoff, 60))
    assert batch_proposal(workshop, 5) == []
    assert [%{waitlist_id: id}] = batch_proposal(other, 5)
    assert id == person.id
  end

  describe "offer pronouns" do
    setup %{workshop: workshop} do
      from = ~U[2025-01-01 12:00:00Z]

      people =
        for {pronouns, index} <-
              Enum.with_index(["he/him", "she/her", nil, "SHE / They", "they/them", "her/hers"]),
            do: waiting_person_fixture(DateTime.add(from, index, :day), pronouns: pronouns)

      %{people: people, workshop: workshop}
    end

    test "an unrestricted workshop proposes everyone in queue order",
         %{workshop: workshop, people: people} do
      assert ids(batch_proposal(workshop, 10)) == Enum.map(people, & &1.id)
    end

    test "a restricted workshop proposes only matching people, still in queue order",
         %{workshop: workshop, people: [he, she, blank, she_they, they, her]} do
      restrict!(workshop, ["she"])
      assert ids(batch_proposal(workshop, 10)) == [she.id, she_they.id, her.id]

      restrict!(workshop, ["she", "they"])
      assert ids(batch_proposal(workshop, 2)) == [she.id, she_they.id]
      assert ids(batch_proposal(workshop, 10)) == [she.id, she_they.id, they.id, her.id]

      refute blank.id in ids(batch_proposal(workshop, 10))
      refute he.id in ids(batch_proposal(workshop, 10))
    end

    test "the restriction is the workshop's own: another workshop still offers to everyone",
         %{workshop: workshop, other: other, people: people} do
      restrict!(workshop, ["she"])
      assert ids(batch_proposal(other, 10)) == Enum.map(people, & &1.id)
    end
  end

  defp restrict!(workshop, sets) do
    assert {:ok, %{offer_pronouns: ^sets}} =
             BeginnersWorkshops.execute(
               {:staff, staff_fixture("beginners_coordinator")},
               {:update_workshop, workshop.id, %{"offer_pronouns" => sets}},
               clock: clock()
             )
  end

  defp ids(people), do: Enum.map(people, & &1.waitlist_id)

  test "a zero-size proposal is empty", %{workshop: workshop} do
    waiting_people_fixture(1)
    assert batch_proposal(workshop, 0) == []
  end
end
