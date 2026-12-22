defmodule Dhc.Notifications.Notification do
  @moduledoc false

  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @type t :: %__MODULE__{}
  schema "notifications" do
    field :principal_id, Ecto.UUID
    field :body, :string
    # ALE-287: application-supplied identity of the logical event, present only
    # for keyed callers. Unique per recipient where set, so a retried creation
    # is a no-op instead of a duplicate row.
    field :notification_key, :string
    # Microseconds, as the column stores them: the paging cursor is this value,
    # and a truncated one skips rows created in the same second.
    field :created_at, :utc_datetime_usec
    field :read_at, :utc_datetime_usec
  end
end
