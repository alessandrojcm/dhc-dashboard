defmodule Dhc.MemberAnnouncementsDeliveryTest do
  # Not async: the provider's answer is set through the mailer's app env.
  use Dhc.DataCase, async: false
  use Oban.Testing, repo: Dhc.Repo

  alias Dhc.Email.AdapterStub
  alias Dhc.Email.Mailer
  alias Dhc.MemberAnnouncements
  alias Dhc.MemberAnnouncements.Announcement
  alias Dhc.MemberAnnouncements.Workers.DeliveryWorker
  alias Dhc.MemberFixtures

  setup do
    original = Application.get_env(:dhc, Mailer)
    on_exit(fn -> Application.put_env(:dhc, Mailer, original) end)

    sender = MemberFixtures.member_fixture(is_active: true)
    body = %{"type" => "doc", "content" => [%{"type" => "paragraph", "content" => []}]}
    text = %{"type" => "text", "text" => "See you there", "marks" => []}
    body = put_in(body, ["content", Access.at(0), "content"], [text])

    {:ok, announcement} =
      MemberAnnouncements.send_announcement(sender.auth_user_id, %{
        "subject" => "AGM",
        "body" => body
      })

    %{announcement: announcement}
  end

  test "a rejection by the provider is final", %{announcement: announcement} do
    answer({422, %{"message" => "invalid from"}})

    assert {:cancel, {:provider_rejected, 422}} = deliver(announcement, attempt: 1)

    assert %{status: :failed, failure_reason: "Email provider rejected" <> _} =
             Repo.get!(Announcement, announcement.id)
  end

  test "an outage is retried and fails only on the last attempt", %{announcement: announcement} do
    for reason <- [{429, %{}}, {503, %{}}, :timeout] do
      answer(reason)
      assert {:error, ^reason} = deliver(announcement, attempt: 1)
      assert %{status: :queued} = Repo.get!(Announcement, announcement.id)
    end

    assert {:error, :timeout} = deliver(announcement, attempt: 5)

    assert %{status: :failed, failure_reason: "Email provider unavailable" <> _} =
             Repo.get!(Announcement, announcement.id)
  end

  test "a job for a missing announcement is cancelled" do
    args = %{"announcement_id" => Ecto.UUID.generate()}
    assert {:cancel, :announcement_not_found} = perform_job(DeliveryWorker, args)
  end

  defp answer(reason),
    do: Application.put_env(:dhc, Mailer, adapter: AdapterStub, stub_result: {:error, reason})

  defp deliver(announcement, opts),
    do: perform_job(DeliveryWorker, %{"announcement_id" => announcement.id}, opts)
end
