defmodule Dhc.Onboarding.InvitationAcceptanceAttempts do
  @moduledoc false

  import Ecto.Query

  alias Dhc.Onboarding.Acceptance.Locked
  alias Dhc.Onboarding.InvitationAcceptanceAttempt
  alias Dhc.Onboarding.InvitationAcceptanceDiscordContinuation
  alias Dhc.Onboarding.InvitationAcceptanceDiscordSubjectClaim
  alias Dhc.Discord.JoinGrant
  alias Dhc.Repo

  @doc """
  Discards the acceptance state of Invitations about to be deleted, unless one
  of them has reached payment or a member.

  Runs in the caller's transaction and must be its first lock: it takes each
  Invitation's principal lock, which every acceptance operation takes first,
  so none of them can move an attempt on after it is judged here.
  """
  @spec discard_unpaid([Ecto.UUID.t()]) :: :ok | {:error, :acceptance_started}
  def discard_unpaid(invitation_ids) do
    invitation_ids
    |> Enum.map(&Ecto.UUID.cast!/1)
    |> Enum.uniq()
    |> Enum.sort()
    |> Enum.each(&Locked.lock_invitation_principal!/1)

    # A declined attempt was cleaned up in Stripe; a processing one has sent
    # nothing there until it carries Stripe state or a running operation.
    started =
      from(a in InvitationAcceptanceAttempt,
        where: a.invitation_id in ^invitation_ids and a.status != "declined",
        where: a.status != "processing" or a.stripe_state != ^%{} or not is_nil(a.operation_token)
      )

    if Repo.exists?(started) do
      {:error, :acceptance_started}
    else
      Enum.each(invitation_ids, &purge_for_invitation/1)
    end
  end

  @spec purge_for_invitation(Ecto.UUID.t()) :: non_neg_integer()
  def purge_for_invitation(invitation_id) do
    Repo.transaction(fn ->
      continuation_ids =
        from(c in InvitationAcceptanceDiscordContinuation,
          where: c.invitation_id == ^invitation_id,
          select: c.id
        )

      Repo.delete_all(
        from(c in InvitationAcceptanceDiscordSubjectClaim,
          where: c.continuation_id in subquery(continuation_ids)
        )
      )

      Repo.delete_all(
        from(g in JoinGrant, where: g.continuation_id in subquery(continuation_ids))
      )

      Repo.delete_all(
        from(c in InvitationAcceptanceDiscordContinuation,
          where: c.invitation_id == ^invitation_id
        )
      )

      {count, _rows} =
        Repo.delete_all(
          from(a in InvitationAcceptanceAttempt, where: a.invitation_id == ^invitation_id)
        )

      count
    end)
    |> then(fn {:ok, count} -> count end)
  end
end
