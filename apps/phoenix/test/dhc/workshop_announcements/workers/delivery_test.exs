defmodule Dhc.WorkshopAnnouncements.DeliveryTest do
  use Dhc.DataCase, async: true
  use Oban.Testing, repo: Dhc.Repo

  alias Dhc.Discord.Worker, as: DiscordWorker
  alias Dhc.Email.Worker, as: EmailWorker
  alias Dhc.MemberFixtures
  alias Dhc.WorkshopAnnouncements.Worker
  alias Dhc.WorkshopFixtures

  test "queues the Discord post and one email per active member" do
    MemberFixtures.member_fixture(is_active: true)
    workshop = workshop!(announce_discord: true, announce_email: true)

    assert :ok = announce(workshop)

    assert [%{args: %{"workshop_id" => workshop_id}}] = all_enqueued(worker: DiscordWorker)
    assert workshop_id == workshop.id
    assert [_ | _] = all_enqueued(worker: EmailWorker)
  end

  test "queues only the channels the Workshop announces on" do
    MemberFixtures.member_fixture(is_active: true)

    assert :ok = announce(workshop!(announce_discord: true, announce_email: false))
    assert [_] = all_enqueued(worker: DiscordWorker)
    assert [] = all_enqueued(worker: EmailWorker)

    assert :ok = announce(workshop!(announce_discord: false, announce_email: false))
    assert [_] = all_enqueued(worker: DiscordWorker)
  end

  defp workshop!(attrs), do: WorkshopFixtures.workshop_fixture([status: "published"] ++ attrs)

  defp announce(workshop) do
    perform_job(Worker, %{
      "workshop_id" => workshop.id,
      "announcement_type" => "status_changed"
    })
  end
end
