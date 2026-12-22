defmodule Dhc.TrainingCalendar.Lease do
  @moduledoc """
  Serializes training calendar passes with a leased row.

  Production reaches PostgreSQL through a transaction-mode pooler, where a
  session advisory lock can be taken on one backend and "released" on another,
  leaving it held. A row needs no session, and holds no connection while the
  pass talks to Google. A crashed pass is replaced once its lease runs out.
  """

  use Ecto.Schema

  import Ecto.Query

  alias Dhc.Repo

  # Longer than the worker's 30-minute execution limit, so a live pass is
  # never overtaken.
  @lease_minutes 35

  @primary_key {:calendar_id, :string, autogenerate: false}
  schema "training_calendar_leases" do
    field :token, Ecto.UUID
    field :leased_until, :utc_datetime_usec
  end

  @doc "Runs `fun` as the calendar's only pass, or returns `{:ok, :busy}`."
  @spec run(String.t(), (-> result)) :: result | {:ok, :busy} when result: term()
  def run(calendar_id, fun) do
    token = Ecto.UUID.generate()

    if claim(calendar_id, token) do
      try do
        fun.()
      after
        release(calendar_id, token)
      end
    else
      {:ok, :busy}
    end
  end

  # One atomic statement: insert the lease, or take over an expired one.
  defp claim(calendar_id, token) do
    now = DateTime.utc_now()
    until = DateTime.add(now, @lease_minutes, :minute)

    expired =
      from(l in __MODULE__,
        where: l.leased_until <= ^now,
        update: [set: [token: ^token, leased_until: ^until]]
      )

    {count, _rows} =
      Repo.insert_all(
        __MODULE__,
        [%{calendar_id: calendar_id, token: token, leased_until: until}],
        on_conflict: expired,
        conflict_target: :calendar_id
      )

    count == 1
  end

  defp release(calendar_id, token) do
    Repo.delete_all(
      from(l in __MODULE__, where: l.calendar_id == ^calendar_id and l.token == ^token)
    )
  end
end
