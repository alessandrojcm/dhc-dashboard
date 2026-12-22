defmodule Dhc.WorkshopsTest do
  @moduledoc """
  Context-level read-model tests for `Dhc.Workshops` (issue #143 prefactor).

  Covers the read-model behavior needed by the three later endpoint slices
  from PRD #142:

    * **Member collection** — Workshop visibility, interest counts,
      pending/confirmed registration counts, current-user interest/registration
      state, and the absence of other attendee identities in the summary.
    * **Coordinator calendar** — non-cancelled filtering, interest +
      registration counts, deterministic ordering.
    * **Attendee/refund management** — attendee status filtering, refund
      inclusion, normalized member/external participant identity, and the
      combined attendee/refund payload.

  These tests assert external read-model behavior (shape, counts, filtering,
  participant normalization) — not internal query mechanics. RBAC itself is
  documented in the `Dhc.Workshops` moduledoc and asserted at the role-list
  level here; controller-layer authorization is verified by future endpoint
  slices.
  """

  use Dhc.DataCase, async: true
  use Oban.Testing, repo: Dhc.Repo

  alias Dhc.Repo
  alias Dhc.WorkshopFixtures
  alias Dhc.Workshops

  # `:binary_id` fields load as 16-byte binaries; normalize to the string UUID
  # form so assertions read against the fixture's string ids.
  defp uuid_to_string(<<_::128>> = value) do
    {:ok, string} = Ecto.UUID.load(value)
    string
  end

  defp uuid_to_string(value), do: value

  # ── RBAC / vocabulary ─────────────────────────────────────────────────

  describe "member_visible_statuses/0" do
    test "returns planned and published only" do
      assert Workshops.member_visible_statuses() == ["planned", "published"]
    end
  end

  # ── Workshop summaries: member collection ─────────────────────────────

  describe "list_workshop_summaries/1 — member collection" do
    test "returns only member-visible statuses when filtered to them" do
      WorkshopFixtures.workshop_fixture(title: "Planned", status: "planned")
      WorkshopFixtures.workshop_fixture(title: "Published", status: "published")
      WorkshopFixtures.workshop_fixture(title: "Finished", status: "finished")
      WorkshopFixtures.workshop_fixture(title: "Cancelled", status: "cancelled")

      summaries = Workshops.list_workshop_summaries(statuses: Workshops.member_visible_statuses())

      titles = Enum.map(summaries, & &1.title)
      assert "Planned" in titles
      assert "Published" in titles
      refute "Finished" in titles
      refute "Cancelled" in titles
      assert [_, _] = summaries
    end

    test "orders by start_date ascending by default" do
      later =
        WorkshopFixtures.workshop_fixture(title: "Later", start_date: ~U[2026-08-01 10:00:00Z])

      earlier =
        WorkshopFixtures.workshop_fixture(title: "Earlier", start_date: ~U[2026-06-01 10:00:00Z])

      summaries = Workshops.list_workshop_summaries(statuses: ~w(planned))

      assert Enum.map(summaries, & &1.title) == ["Earlier", "Later"]
      assert uuid_to_string(summaries |> hd() |> Map.get(:id)) == uuid_to_string(earlier.id)
      assert uuid_to_string(summaries |> Enum.at(1) |> Map.get(:id)) == uuid_to_string(later.id)
    end

    test "interest_count reflects expressed interest" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture(first_name: "A", last_name: "B")
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture(first_name: "C", last_name: "D")
      WorkshopFixtures.interest_fixture(workshop.id, u1)
      WorkshopFixtures.interest_fixture(workshop.id, u2)

      [summary] = Workshops.list_workshop_summaries(statuses: ~w(planned))

      assert summary.interest_count == 2
    end

    test "pending and confirmed registration counts are reported separately" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u3} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u1,
        status: "pending"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u2,
        status: "confirmed"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u3,
        status: "confirmed"
      )

      [summary] = Workshops.list_workshop_summaries(statuses: ~w(published))

      assert summary.pending_registration_count == 1
      assert summary.confirmed_registration_count == 2
    end

    test "cancelled and refunded registrations are not counted toward availability" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u1,
        status: "cancelled"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u2,
        status: "refunded"
      )

      [summary] = Workshops.list_workshop_summaries(statuses: ~w(published))

      assert summary.pending_registration_count == 0
      assert summary.confirmed_registration_count == 0
    end

    test "the summary does not expose other attendee identities" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      %{auth_user_id: u1} =
        WorkshopFixtures.member_fixture(first_name: "Secret", last_name: "Member")

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u1,
        status: "confirmed"
      )

      [summary] = Workshops.list_workshop_summaries(statuses: ~w(published))

      # The summary carries counts only — no attendee rows, no participant
      # identities. Those live behind the coordinator attendee/refund read.
      refute Map.has_key?(summary, :attendees)
      refute Map.has_key?(summary, :participant)
      refute Map.has_key?(summary, :member_first_name)
      refute Map.has_key?(summary, :attendee_count)
    end

    test "summary DTOs use Workshop vocabulary, not club_activity* field names" do
      WorkshopFixtures.workshop_fixture(status: "planned")

      [summary] = Workshops.list_workshop_summaries(statuses: ~w(planned))

      # Domain fields present.
      for field <-
            ~w(id title description location start_date end_date max_capacity price_member price_non_member is_public refund_days status interest_count pending_registration_count confirmed_registration_count registration_count places_remaining is_at_capacity)a do
        assert Map.has_key?(summary, field), "missing domain field #{inspect(field)}"
      end

      # Persistence/internal names absent from the public DTO.
      refute Map.has_key?(summary, :club_activity_id)
      refute Map.has_key?(summary, :club_activity_status)
      refute Map.has_key?(summary, :user_interest)
      refute Map.has_key?(summary, :user_registrations)
    end
  end

  # ── Workshop summaries: coordinator calendar ──────────────────────────

  describe "list_workshop_summaries/1 — coordinator calendar" do
    test "excludes cancelled Workshops when exclude_statuses is used" do
      WorkshopFixtures.workshop_fixture(title: "Planned", status: "planned")
      WorkshopFixtures.workshop_fixture(title: "Published", status: "published")
      WorkshopFixtures.workshop_fixture(title: "Finished", status: "finished")
      cancelled = WorkshopFixtures.workshop_fixture(title: "Cancelled", status: "cancelled")

      summaries = Workshops.list_workshop_summaries(exclude_statuses: ~w(cancelled))

      titles = Enum.map(summaries, & &1.title)
      assert "Planned" in titles
      assert "Published" in titles
      assert "Finished" in titles
      refute "Cancelled" in titles
      assert [_, _, _] = summaries
      refute uuid_to_string(cancelled.id) in Enum.map(summaries, &uuid_to_string(&1.id))
    end

    test "registration counts cover pending and confirmed across many registrations" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      for _ <- 1..3 do
        %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "pending"
        )
      end

      for _ <- 1..2 do
        %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "confirmed"
        )
      end

      # Only the published workshop exists in this test's sandbox, so the
      # non-cancelled list returns exactly its summary.
      [summary] = Workshops.list_workshop_summaries(exclude_statuses: ~w(cancelled))

      assert summary.pending_registration_count == 3
      assert summary.confirmed_registration_count == 2
    end

    test "interest_count and registration counts coexist without cross-inflation" do
      # A workshop with both interests and registrations must not have its
      # interest count inflated by the registration join (or vice versa).
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      %{auth_user_id: i1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: i2} = WorkshopFixtures.member_fixture()
      WorkshopFixtures.interest_fixture(workshop.id, i1)
      WorkshopFixtures.interest_fixture(workshop.id, i2)

      %{auth_user_id: r1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: r2} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: r1,
        status: "confirmed"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: r2,
        status: "pending"
      )

      [summary] =
        Workshops.list_workshop_summaries(exclude_statuses: ~w(cancelled))
        |> Enum.filter(&(&1.status == "published"))

      assert summary.interest_count == 2
      assert summary.pending_registration_count == 1
      assert summary.confirmed_registration_count == 1
    end

    test "the calendar summary does not carry current-user registration data" do
      %{auth_user_id: user_id} = WorkshopFixtures.member_fixture()
      workshop = WorkshopFixtures.workshop_fixture(status: "published", created_by: nil)

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: user_id,
        status: "confirmed"
      )

      [summary] =
        Workshops.list_workshop_summaries(exclude_statuses: ~w(cancelled))
        |> Enum.filter(&(&1.id == workshop.id))

      # The calendar DTO must not carry current-user registration artifacts
      # (PRD #142: that was a PostgREST join artifact). The summary is
      # user-agnostic; current-user state is a separate helper.
      refute Map.has_key?(summary, :current_user_registration)
      refute Map.has_key?(summary, :user_registrations)
      refute Map.has_key?(summary, :user_interest)
    end
  end

  # ── Single workshop summary ───────────────────────────────────────────

  describe "workshop_summary/1" do
    test "returns the summary for an existing Workshop" do
      workshop = WorkshopFixtures.workshop_fixture(title: "Solo", status: "published")
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed"
      )

      summary = Workshops.workshop_summary(workshop.id)

      assert summary.title == "Solo"
      assert summary.status == "published"
      assert summary.confirmed_registration_count == 1
      assert uuid_to_string(summary.id) == uuid_to_string(workshop.id)
    end

    test "returns nil for a missing Workshop" do
      missing_id = Ecto.UUID.generate()

      assert Workshops.workshop_summary(missing_id) == nil
    end

    test "carries the manually entered destination text (ALE-440)" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          destination_text: "National Basketball Arena, Tymon Park, Dublin 6w"
        )

      summary = Workshops.workshop_summary(workshop.id)

      assert summary.destination_text == "National Basketball Arena, Tymon Park, Dublin 6w"

      legacy = WorkshopFixtures.workshop_fixture(title: "Legacy")

      legacy_summary = Workshops.workshop_summary(legacy.id)

      assert legacy_summary.destination_text == nil
    end
  end

  # ── Calendar source projection (ALE-440 destination location) ────────

  describe "calendar_projection/1" do
    test "derives the native location from the manual destination text" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          destination_text: "National Basketball Arena, Tymon Park, Dublin 6w"
        )

      projection = Workshops.calendar_projection(workshop.id)

      assert projection.location == "National Basketball Arena, Tymon Park, Dublin 6w"
      # The projection stays closed: no place ID or other new detail leaks
      # into Calendar content.
      assert Map.keys(projection) |> Enum.sort() ==
               [:end_date, :id, :location, :start_date, :status, :title]
    end

    test "falls back to the short venue label for legacy and label-only rows" do
      workshop = WorkshopFixtures.workshop_fixture(location: "Club hall")

      assert Workshops.calendar_projection(workshop.id).location == "Club hall"

      # A selected Google place stores no text, so the label is the Calendar
      # location and the place serves directions on the pages (ALE-442).
      selected =
        WorkshopFixtures.workshop_fixture(
          destination_provider: "google",
          destination_place_id: "place_hall",
          destination_selected_at: ~U[2026-01-01 00:00:00Z]
        )

      assert Workshops.calendar_projection(selected.id).location == "Test Location"
    end

    test "keeps the launch projection's location consistent with the source projection" do
      now = DateTime.utc_now()

      workshop =
        WorkshopFixtures.workshop_fixture(
          destination_text: "Arena, Tymon Park",
          start_date: DateTime.add(now, 1, :day) |> DateTime.truncate(:second)
        )

      [source] = Workshops.calendar_launch_sources(now)
      assert source.id == uuid_to_string(workshop.id)
      assert source.location == "Arena, Tymon Park"
      assert source.location == Workshops.calendar_projection(workshop.id).location
    end
  end

  # ── Workshop management lifecycle ─────────────────────────────────────

  describe "create_workshop/2" do
    test "creates a planned Workshop and records the coordinator as creator" do
      %{auth_user_id: creator_id} = WorkshopFixtures.member_fixture()

      assert {:ok, workshop} =
               Workshops.create_workshop(
                 valid_workshop_attrs(%{title: "Intro Workshop"}),
                 creator_id
               )

      assert workshop.title == "Intro Workshop"
      assert workshop.status == "planned"
      assert uuid_to_string(workshop.created_by) == creator_id
    end

    test "validates required management fields" do
      assert {:error, changeset} = Workshops.create_workshop(%{title: ""}, Ecto.UUID.generate())

      assert %{title: [_], location: [_], start_date: [_], end_date: [_]} = errors_on(changeset)
    end

    # ── ALE-440: manually entered destinations ───────────────────────────

    test "creates a Workshop with a manual destination" do
      %{auth_user_id: creator_id} = WorkshopFixtures.member_fixture()

      assert {:ok, workshop} =
               Workshops.create_workshop(
                 valid_workshop_attrs(%{
                   destination_text: "National Basketball Arena, Tymon Park, Dublin 6w"
                 }),
                 creator_id
               )

      assert workshop.destination_text == "National Basketball Arena, Tymon Park, Dublin 6w"
      # The short venue label stays required and independent.
      assert workshop.location == "Main Hall"
    end

    test "creates a label-only Workshop with no destination" do
      %{auth_user_id: creator_id} = WorkshopFixtures.member_fixture()

      assert {:ok, workshop} =
               Workshops.create_workshop(valid_workshop_attrs(), creator_id)

      assert workshop.destination_text == nil
      assert workshop.destination_place_id == nil
    end

    test "refuses manual text beside a selected place (ALE-442)" do
      assert {:error, changeset} =
               Workshops.create_workshop(
                 valid_workshop_attrs(%{
                   destination_text: "Our hall",
                   destination_place_id: "place_hall"
                 }),
                 Ecto.UUID.generate()
               )

      assert %{destination_text: [_]} = errors_on(changeset)
    end

    test "the database refuses manual text beside a place for out-of-seam writers" do
      workshop = WorkshopFixtures.workshop_fixture(destination_text: "Our hall")

      assert_raise Postgrex.Error, ~r/club_activities_destination_text_or_place/, fn ->
        Repo.update_all(
          from(w in Dhc.Workshops.Workshop, where: w.id == ^workshop.id),
          set: [
            destination_provider: "google",
            destination_place_id: "place_hall",
            destination_selected_at: ~U[2026-01-01 00:00:00Z]
          ]
        )
      end
    end

    test "trims destination text and treats blank entries as absent" do
      %{auth_user_id: creator_id} = WorkshopFixtures.member_fixture()

      assert {:ok, workshop} =
               Workshops.create_workshop(
                 valid_workshop_attrs(%{destination_text: "  Main Sports Hall  "}),
                 creator_id
               )

      assert workshop.destination_text == "Main Sports Hall"

      assert {:ok, blank} =
               Workshops.create_workshop(
                 valid_workshop_attrs(%{destination_text: "   "}),
                 creator_id
               )

      assert blank.destination_text == nil
    end
  end

  describe "update_workshop/2" do
    test "updates planned Workshop details" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")

      assert {:ok, updated} =
               Workshops.update_workshop(workshop.id, %{
                 title: "Updated",
                 max_capacity: 30,
                 price_member: 1500.0
               })

      assert updated.title == "Updated"
      assert updated.max_capacity == 30
      assert updated.price_member == 1500.0
    end

    test "rejects non-pricing edits once published" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      assert {:error, :not_editable} = Workshops.update_workshop(workshop.id, %{title: "Nope"})
    end

    test "allows published pricing edits while there are zero active registrations" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published", price_member: 1000.0)

      assert {:ok, updated} = Workshops.update_workshop(workshop.id, %{price_member: 1200.0})

      assert updated.price_member == 1200.0
    end

    test "rejects published pricing edits when active registrations exist" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published", price_member: 1000.0)
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed"
      )

      assert {:error, :pricing_locked} =
               Workshops.update_workshop(workshop.id, %{price_member: 1200.0})
    end

    # ── ALE-440: manually entered destinations on update ────────────────

    test "omitted destination fields preserve the stored destination" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          destination_text: "National Basketball Arena, Tymon Park, Dublin 6w"
        )

      assert {:ok, updated} = Workshops.update_workshop(workshop.id, %{title: "Unrelated edit"})

      assert updated.title == "Unrelated edit"
      assert updated.destination_text == "National Basketball Arena, Tymon Park, Dublin 6w"
    end

    test "an explicit clear removes the stored destination" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          destination_text: "National Basketball Arena, Tymon Park, Dublin 6w"
        )

      assert {:ok, updated} =
               Workshops.update_workshop(workshop.id, %{
                 destination_text: nil
               })

      assert updated.destination_text == nil
      # The short label survives a destination clear.
      assert updated.location == "Test Location"
    end

    test "replaces a stored destination" do
      workshop =
        WorkshopFixtures.workshop_fixture(destination_text: "Old Arena, Old address")

      assert {:ok, updated} =
               Workshops.update_workshop(workshop.id, %{
                 destination_text: "New Hall, New address"
               })

      assert updated.destination_text == "New Hall, New address"
    end

    test "destination edits are general edits, not covered by the pricing exception" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          status: "published",
          destination_text: nil
        )

      assert {:error, :not_editable} =
               Workshops.update_workshop(workshop.id, %{destination_text: "Arena"})

      assert {:error, :not_editable} =
               Workshops.update_workshop(workshop.id, %{destination_place_id: "place_hall"})
    end
  end

  describe "delete_workshop/1" do
    @tag :workshop_archival
    test "hard-deletes Workshops with no registrations and returns {:ok, :deleted}" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")

      assert {:ok, :deleted} = Workshops.delete_workshop(workshop.id)
      assert Workshops.workshop_summary(workshop.id) == nil
    end

    @tag :workshop_archival
    test "hard-deletes a Workshop with no registrations regardless of status" do
      # ALE-181 dropped the status gate: a published Workshop with no
      # registrations is hard-deleted, not rejected.
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      assert {:ok, :deleted} = Workshops.delete_workshop(workshop.id)
      assert Workshops.workshop_summary(workshop.id) == nil
    end

    @tag :workshop_archival
    test "archives Workshops with registrations and returns {:ok, :archived, summary}" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed"
      )

      assert {:ok, :archived, summary} = Workshops.delete_workshop(workshop.id)

      assert summary.id == workshop.id
      assert summary.status == "published"

      # The Workshop is soft-deleted: it drops out of the summary read but
      # the row is retained (the financial-tail FKs are RESTRICT).
      assert Workshops.workshop_summary(workshop.id) == nil

      assert Repo.get(Dhc.Workshops.Workshop, workshop.id).archived_at != nil
    end

    @tag :workshop_archival
    test "rejects an already-archived Workshop with {:error, :already_archived}" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed"
      )

      assert {:ok, :archived, _} = Workshops.delete_workshop(workshop.id)
      assert {:error, :already_archived} = Workshops.delete_workshop(workshop.id)
    end

    test "returns {:error, :not_found} for unknown Workshop ids" do
      assert {:error, :not_found} = Workshops.delete_workshop(Ecto.UUID.generate())
    end
  end

  describe "publish_workshop/1 and cancel_workshop/1" do
    test "publishes planned Workshops" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")

      assert {:ok, published} = Workshops.publish_workshop(workshop.id)

      assert published.status == "published"
    end

    test "queues the announcement when the Workshop opted into a channel" do
      workshop =
        WorkshopFixtures.workshop_fixture(
          status: "planned",
          announce_email: true,
          announce_discord: false
        )

      assert {:ok, _published} = Workshops.publish_workshop(workshop.id)

      assert_enqueued(
        worker: Dhc.WorkshopAnnouncements.Worker,
        args: %{"workshop_id" => workshop.id, "announcement_type" => "status_changed"}
      )
    end

    test "queues no announcement when no channel is on" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")

      assert {:ok, _published} = Workshops.publish_workshop(workshop.id)

      refute_enqueued(worker: Dhc.WorkshopAnnouncements.Worker)
    end

    test "queues no announcement when publishing is refused" do
      published =
        WorkshopFixtures.workshop_fixture(status: "published", announce_email: true)

      assert {:error, :not_publishable} = Workshops.publish_workshop(published.id)

      refute_enqueued(worker: Dhc.WorkshopAnnouncements.Worker)
    end

    test "cancels published Workshops" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")

      assert {:ok, cancelled} = Workshops.cancel_workshop(workshop.id)

      assert cancelled.status == "cancelled"
    end

    test "rejects invalid lifecycle transitions" do
      planned = WorkshopFixtures.workshop_fixture(status: "planned")
      published = WorkshopFixtures.workshop_fixture(status: "published")

      assert {:error, :not_cancellable} = Workshops.cancel_workshop(planned.id)
      assert {:error, :not_publishable} = Workshops.publish_workshop(published.id)
    end
  end

  # ── Counts ────────────────────────────────────────────────────────────

  describe "interest_count/1" do
    test "counts interests for a Workshop" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()
      WorkshopFixtures.interest_fixture(workshop.id, u1)
      WorkshopFixtures.interest_fixture(workshop.id, u2)

      assert Workshops.interest_count(workshop.id) == 2
    end

    test "returns 0 for a Workshop with no interest" do
      workshop = WorkshopFixtures.workshop_fixture()

      assert Workshops.interest_count(workshop.id) == 0
    end
  end

  describe "registration_counts/1" do
    test "reports pending and confirmed counts" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u1,
        status: "pending"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u2,
        status: "confirmed"
      )

      counts = Workshops.registration_counts(workshop.id)

      assert counts == %{pending: 1, confirmed: 1}
    end

    test "returns zeroed counts for a Workshop with no registrations" do
      workshop = WorkshopFixtures.workshop_fixture()

      assert Workshops.registration_counts(workshop.id) == %{pending: 0, confirmed: 0}
    end
  end

  describe "capacity_projection/1" do
    test "keeps uncapped Workshops unlimited" do
      assert Workshops.capacity_projection(%{
               max_capacity: nil,
               pending_registration_count: 2,
               confirmed_registration_count: 1
             }) == %{
               registration_count: 3,
               places_remaining: nil,
               is_at_capacity: false
             }
    end
  end

  # ── Current-user state ────────────────────────────────────────────────

  describe "current_user_interest?/2" do
    test "is true when the member expressed interest" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()
      WorkshopFixtures.interest_fixture(workshop.id, uid)

      assert Workshops.current_user_interest?(workshop.id, uid) == true
    end

    test "is false when the member has not expressed interest" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      assert Workshops.current_user_interest?(workshop.id, uid) == false
    end
  end

  describe "toggle_interest/2" do
    test "expresses interest in a planned Workshop when none exists" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      assert {:ok, %{interested: true, action: "expressed", message: message}} =
               Workshops.toggle_interest(workshop.id, uid)

      assert message == "Interest expressed successfully"
      assert Workshops.current_user_interest?(workshop.id, uid)
      assert Workshops.interest_count(workshop.id) == 1
    end

    test "withdraws existing interest in a planned Workshop" do
      workshop = WorkshopFixtures.workshop_fixture(status: "planned")
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()
      WorkshopFixtures.interest_fixture(workshop.id, uid)

      assert {:ok, %{interested: false, action: "withdrawn", message: message}} =
               Workshops.toggle_interest(workshop.id, uid)

      assert message == "Interest withdrawn successfully"
      refute Workshops.current_user_interest?(workshop.id, uid)
      assert Workshops.interest_count(workshop.id) == 0
    end

    test "rejects published Workshops" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      assert {:error, :not_planned} = Workshops.toggle_interest(workshop.id, uid)
    end

    test "returns not_found for a missing Workshop" do
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      assert {:error, :not_found} = Workshops.toggle_interest(Ecto.UUID.generate(), uid)
    end
  end

  describe "current_user_registration/2" do
    test "returns the member's registration id and status" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "confirmed"
        )

      result = Workshops.current_user_registration(workshop.id, uid)

      assert uuid_to_string(result.id) == uuid_to_string(reg.id)
      assert result.status == "confirmed"
    end

    test "returns nil when the member has no registration" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      assert Workshops.current_user_registration(workshop.id, uid) == nil
    end

    test "returns a refunded registration so the endpoint can derive refunded state" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "refunded"
      )

      assert %{status: "refunded"} = Workshops.current_user_registration(workshop.id, uid)
    end

    test "a member who cancelled and registered again is shown the live registration" do
      workshop = WorkshopFixtures.workshop_fixture(status: "published")
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()
      now = DateTime.utc_now(:second)

      # The live row is neither the first nor the last inserted.
      for {status, minutes} <- [{"cancelled", -30}, {"confirmed", -20}, {"refunded", -10}] do
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: status,
          created_at: DateTime.add(now, minutes, :minute)
        )
      end

      assert %{status: "confirmed"} = Workshops.current_user_registration(workshop.id, uid)

      assert [%{current_user_registration: %{status: "confirmed"}}] =
               Workshops.list_member_workshops(uid)
    end

    test "carries the refund answer the refund command would give" do
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()
      soon = DateTime.add(DateTime.utc_now(:second), 1, :day)
      later = DateTime.add(DateTime.utc_now(:second), 30, :day)

      for {start, refund_days, amount, expected} <- [
            {later, 3, 1000,
             %{eligible: true, reason: nil, deadline: DateTime.add(later, -3, :day)}},
            {soon, 3, 1000,
             %{eligible: false, reason: :deadline_passed, deadline: DateTime.add(soon, -3, :day)}},
            {soon, nil, 1000, %{eligible: true, reason: nil, deadline: nil}},
            {later, nil, 0, %{eligible: false, reason: :not_paid, deadline: nil}}
          ] do
        workshop =
          WorkshopFixtures.workshop_fixture(
            start_date: start,
            end_date: DateTime.add(start, 2, :hour)
          )

        # Inserting nil would fall back to the column's default.
        workshop |> Ecto.Changeset.change(refund_days: refund_days) |> Repo.update!()

        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "confirmed",
          amount_paid: amount
        )

        assert Workshops.current_user_registration(workshop.id, uid).refund_eligibility ==
                 expected

        assert [%{refund_eligibility: ^expected}] =
                 Workshops.list_workshop_attendees(workshop.id)
      end
    end
  end

  # ── Attendees ─────────────────────────────────────────────────────────

  describe "list_workshop_attendees/1" do
    test "returns only confirmed and pending registrations" do
      workshop = WorkshopFixtures.workshop_fixture()

      %{auth_user_id: confirmed_uid} =
        WorkshopFixtures.member_fixture(first_name: "Con", last_name: "Firmed")

      %{auth_user_id: pending_uid} =
        WorkshopFixtures.member_fixture(first_name: "Pen", last_name: "Ding")

      %{auth_user_id: cancelled_uid} =
        WorkshopFixtures.member_fixture(first_name: "Can", last_name: "Celled")

      %{auth_user_id: refunded_uid} =
        WorkshopFixtures.member_fixture(first_name: "Ref", last_name: "Unded")

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: confirmed_uid,
        status: "confirmed"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: pending_uid,
        status: "pending"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: cancelled_uid,
        status: "cancelled"
      )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: refunded_uid,
        status: "refunded"
      )

      attendees = Workshops.list_workshop_attendees(workshop.id)

      statuses = Enum.map(attendees, & &1.status) |> Enum.sort()
      assert statuses == ["confirmed", "pending"]
      assert [_, _] = attendees
    end

    test "orders attendees by created_at ascending" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture(first_name: "First", last_name: "Reg")

      %{auth_user_id: u2} =
        WorkshopFixtures.member_fixture(first_name: "Second", last_name: "Reg")

      earlier = ~U[2026-06-01 10:00:00Z]
      later = ~U[2026-06-02 10:00:00Z]

      # Insert in reverse chronological order to prove the read orders by
      # created_at, not insertion order.
      second_reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u2,
          status: "confirmed",
          created_at: later
        )

      first_reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u1,
          status: "confirmed",
          created_at: earlier
        )

      attendees = Workshops.list_workshop_attendees(workshop.id)

      assert uuid_to_string(hd(attendees).id) == uuid_to_string(first_reg.id)
      assert uuid_to_string(Enum.at(attendees, 1).id) == uuid_to_string(second_reg.id)
    end

    test "normalizes a member participant with display name and no email" do
      workshop = WorkshopFixtures.workshop_fixture()

      %{auth_user_id: uid} =
        WorkshopFixtures.member_fixture(first_name: "Ada", last_name: "Lovelace")

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed",
        # ALE-181: participant identity is the registration snapshot, not a
        # live join. The fixture does not resolve the profile name, so the
        # test passes the snapshot it expects to read back.
        display_name: "Ada Lovelace"
      )

      [attendee] = Workshops.list_workshop_attendees(workshop.id)

      assert attendee.participant == %{
               type: :member,
               display_name: "Ada Lovelace",
               email: nil
             }
    end

    test "normalizes an external participant with display name and email" do
      workshop = WorkshopFixtures.workshop_fixture()

      ext =
        WorkshopFixtures.external_user_fixture(
          first_name: "Grace",
          last_name: "Hopper",
          email: "grace@example.com"
        )

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        external_user_id: ext.id,
        status: "confirmed",
        # ALE-181: participant identity is the registration snapshot.
        display_name: "Grace Hopper",
        email: "grace@example.com"
      )

      [attendee] = Workshops.list_workshop_attendees(workshop.id)

      assert attendee.participant == %{
               type: :external,
               display_name: "Grace Hopper",
               email: "grace@example.com"
             }
    end

    test "attendee DTO uses Workshop vocabulary and hides the storage join" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: uid,
        status: "confirmed"
      )

      [attendee] = Workshops.list_workshop_attendees(workshop.id)

      # Domain fields present.
      for field <- ~w(id status attendance_status amount_paid currency registered_at participant)a do
        assert Map.has_key?(attendee, field), "missing domain field #{inspect(field)}"
      end

      # Storage join shapes absent — participant is normalized.
      refute Map.has_key?(attendee, :user_profiles)
      refute Map.has_key?(attendee, :external_users)
      refute Map.has_key?(attendee, :member_first_name)
      refute Map.has_key?(attendee, :external_first_name)
    end

    test "returns an empty list for a Workshop with no matching registrations" do
      workshop = WorkshopFixtures.workshop_fixture()

      assert Workshops.list_workshop_attendees(workshop.id) == []
    end
  end

  # ── Refunds ───────────────────────────────────────────────────────────

  describe "list_workshop_refunds/1" do
    test "returns refunds for the Workshop's registrations regardless of refund status" do
      workshop = WorkshopFixtures.workshop_fixture()

      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()

      reg1 =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u1,
          status: "refunded"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg1.id, status: "pending")

      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()

      reg2 =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u2,
          status: "refunded"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg2.id, status: "completed")

      # A third registration with no refund proves refunds are not invented
      # and that the read only returns rows that exist.
      %{auth_user_id: u3} = WorkshopFixtures.member_fixture()

      WorkshopFixtures.registration_fixture(
        workshop_id: workshop.id,
        member_user_id: u3,
        status: "confirmed"
      )

      refunds = Workshops.list_workshop_refunds(workshop.id)

      # No status filter — both pending and completed refunds are returned.
      assert [_, _] = refunds
      statuses = Enum.map(refunds, & &1.status) |> Enum.sort()
      assert statuses == ["completed", "pending"]
    end

    test "orders refunds by requested_at descending" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: u1} = WorkshopFixtures.member_fixture()
      %{auth_user_id: u2} = WorkshopFixtures.member_fixture()

      reg1 =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u1,
          status: "refunded"
        )

      reg2 =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: u2,
          status: "refunded"
        )

      earlier = ~U[2026-06-01 10:00:00Z]
      later = ~U[2026-06-02 10:00:00Z]

      WorkshopFixtures.refund_fixture(registration_id: reg1.id, requested_at: earlier)
      WorkshopFixtures.refund_fixture(registration_id: reg2.id, requested_at: later)

      refunds = Workshops.list_workshop_refunds(workshop.id)

      assert Enum.map(refunds, & &1.requested_at) == [later, earlier]
    end

    test "normalizes a member participant on a refund" do
      workshop = WorkshopFixtures.workshop_fixture()

      %{auth_user_id: uid} =
        WorkshopFixtures.member_fixture(first_name: "Alan", last_name: "Turing")

      reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "refunded",
          # ALE-181: participant identity is the registration snapshot.
          display_name: "Alan Turing"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg.id)

      [refund] = Workshops.list_workshop_refunds(workshop.id)

      assert refund.participant == %{
               type: :member,
               display_name: "Alan Turing",
               email: nil
             }
    end

    test "normalizes an external participant on a refund" do
      workshop = WorkshopFixtures.workshop_fixture()

      ext =
        WorkshopFixtures.external_user_fixture(
          first_name: "Katherine",
          last_name: "Johnson",
          email: "katherine@example.com"
        )

      reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          external_user_id: ext.id,
          status: "refunded",
          # ALE-181: participant identity is the registration snapshot.
          display_name: "Katherine Johnson",
          email: "katherine@example.com"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg.id)

      [refund] = Workshops.list_workshop_refunds(workshop.id)

      assert refund.participant == %{
               type: :external,
               display_name: "Katherine Johnson",
               email: "katherine@example.com"
             }
    end

    test "refund DTO uses Workshop vocabulary and hides the storage join" do
      workshop = WorkshopFixtures.workshop_fixture()
      %{auth_user_id: uid} = WorkshopFixtures.member_fixture()

      reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "refunded"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg.id)

      [refund] = Workshops.list_workshop_refunds(workshop.id)

      for field <-
            ~w(id registration_id refund_amount refund_reason status requested_at participant)a do
        assert Map.has_key?(refund, field), "missing domain field #{inspect(field)}"
      end

      refute Map.has_key?(refund, :user_profiles)
      refute Map.has_key?(refund, :external_users)
      refute Map.has_key?(refund, :club_activity_registrations)
    end

    test "returns an empty list for a Workshop with no refunds" do
      workshop = WorkshopFixtures.workshop_fixture()

      assert Workshops.list_workshop_refunds(workshop.id) == []
    end
  end

  # ── Combined attendee/refund payload ──────────────────────────────────

  describe "workshop_attendees_and_refunds/1" do
    test "returns workshop summary, attendees, and refunds together" do
      workshop = WorkshopFixtures.workshop_fixture(title: "Managed", status: "published")

      %{auth_user_id: uid} =
        WorkshopFixtures.member_fixture(first_name: "Member", last_name: "One")

      reg =
        WorkshopFixtures.registration_fixture(
          workshop_id: workshop.id,
          member_user_id: uid,
          status: "confirmed"
        )

      WorkshopFixtures.refund_fixture(registration_id: reg.id)

      result = Workshops.workshop_attendees_and_refunds(workshop.id)

      assert result.workshop.title == "Managed"
      assert [_attendee] = result.attendees
      assert [_refund] = result.refunds
      assert hd(result.attendees).participant.type == :member
      assert hd(result.refunds).participant.type == :member
    end

    test "returns nil workshop for a missing Workshop (so endpoints can 404)" do
      missing_id = Ecto.UUID.generate()

      result = Workshops.workshop_attendees_and_refunds(missing_id)

      assert result.workshop == nil
      assert result.attendees == []
      assert result.refunds == []
    end
  end

  defp valid_workshop_attrs(overrides \\ %{}) do
    %{
      title: "Test Workshop",
      description: "A workshop",
      location: "Main Hall",
      start_date: ~U[2026-09-01 10:00:00Z],
      end_date: ~U[2026-09-01 12:00:00Z],
      max_capacity: 20,
      price_member: 1000.0,
      price_non_member: 2000.0,
      is_public: false,
      refund_days: 3,
      announce_discord: false,
      announce_email: false
    }
    |> Map.merge(overrides)
  end
end
