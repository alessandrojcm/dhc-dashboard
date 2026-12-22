defmodule Dhc.WorkshopAnnouncements do
  @moduledoc """
  Context module for workshop announcement processing.

  Provides database queries and message formatting for the
  `Dhc.WorkshopAnnouncements.Worker`. This separation keeps the worker
  focused on job orchestration while the context handles domain logic.
  """

  import Ecto.Query

  require Logger

  alias Dhc.ClubCalendar
  alias Dhc.Repo
  alias Dhc.WorkshopAnnouncements.Worker

  @type workshop :: %{
          id: String.t(),
          title: String.t(),
          location: String.t(),
          start_date: DateTime.t(),
          status: String.t(),
          announce_discord: boolean(),
          announce_email: boolean()
        }

  @type active_user :: %{
          user_id: String.t(),
          email: String.t(),
          first_name: String.t(),
          last_name: String.t()
        }

  @doc """
  Queues the announcement of `workshop` on the channels it opted into.

  Runs inside the caller's transaction, so the job commits or rolls back with
  the change it announces. A Workshop with neither channel on queues nothing.
  The worker re-reads the Workshop when it runs and fans out one Discord post
  and one email per active member.
  """
  @spec queue(
          %{id: String.t(), announce_discord: boolean(), announce_email: boolean()},
          String.t()
        ) :: :ok
  def queue(%{announce_discord: false, announce_email: false}, _announcement_type), do: :ok

  def queue(%{id: workshop_id}, announcement_type) do
    {:ok, _job} =
      %{"workshop_id" => workshop_id, "announcement_type" => announcement_type}
      |> Worker.new()
      |> Oban.insert()

    :ok
  end

  @doc """
  Fetches a workshop by its UUID.

  Returns `{:ok, workshop}` if found, `{:error, :not_found}` otherwise.
  """
  @spec fetch_workshop(String.t()) :: {:ok, workshop()} | {:error, :not_found}
  def fetch_workshop(workshop_id) do
    query =
      from ca in "club_activities",
        where: ca.id == ^Ecto.UUID.dump!(workshop_id),
        select: %{
          # A schemaless `id` loads as a raw 16-byte binary, which cannot be
          # encoded into the Discord job's JSON args.
          id: type(ca.id, Ecto.UUID),
          title: ca.title,
          location: ca.location,
          start_date: ca.start_date,
          status: ca.status,
          announce_discord: ca.announce_discord,
          announce_email: ca.announce_email
        }

    case Repo.one(query) do
      nil ->
        Logger.error("[workshop-announcements] Workshop not found",
          workshop_id: workshop_id
        )

        {:error, :not_found}

      workshop ->
        {:ok, workshop}
    end
  end

  @doc """
  Lists all active users with email addresses.

  Returns a list of maps with `user_id`, `email`, `first_name`, and `last_name`.
  """
  @spec list_active_users() :: [active_user()]
  def list_active_users do
    query =
      from up in "user_profiles",
        join: principal in "principals",
        on: up.principal_id == principal.id,
        where: up.is_active == true and not is_nil(principal.email),
        select: %{
          user_id: up.principal_id,
          email: principal.email,
          first_name: up.first_name,
          last_name: up.last_name
        }

    Repo.all(query)
  end

  @doc """
  Formats a Discord message for a single workshop announcement.

  Generates a human-readable message with emoji headers based on the
  announcement type and workshop status.
  """
  @spec format_discord_message(workshop(), String.t()) :: String.t()
  def format_discord_message(workshop, announcement_type) do
    discord_message(
      announcement_type,
      workshop.status,
      workshop,
      format_date(workshop.start_date)
    )
  end

  defp discord_message("created", "planned", workshop, date),
    do:
      "📅 **New Workshop Being Planned:**\n• #{workshop.title} on #{date} at #{workshop.location}\nHead to \"My Workshops\" to express your interest!"

  defp discord_message("created", "published", workshop, date),
    do:
      "🎯 **Registration Now Open:**\n• #{workshop.title} on #{date} at #{workshop.location}\nHead to \"My Workshops\" to register!"

  defp discord_message("created", _status, workshop, date),
    do: "🗡️ **Workshop Update:**\n• #{workshop.title} on #{date} at #{workshop.location}"

  defp discord_message("status_changed", "published", workshop, date),
    do:
      "🎯 **Registration Now Open:**\n• #{workshop.title} on #{date} at #{workshop.location}\nHead to \"My Workshops\" to register!"

  defp discord_message("status_changed", "cancelled", workshop, date),
    do: "❌ **Cancelled Workshop:**\n• #{workshop.title} scheduled for #{date} has been cancelled"

  defp discord_message("status_changed", _status, workshop, date),
    do: "🗡️ **Workshop Status Update:**\n• #{workshop.title} on #{date} at #{workshop.location}"

  defp discord_message("time_changed", _status, workshop, date),
    do:
      "⏰ **Schedule Change:**\n• #{workshop.title} is now scheduled for #{date} at #{workshop.location}"

  defp discord_message("location_changed", _status, workshop, date),
    do:
      "📍 **Location Change:**\n• #{workshop.title} on #{date} will now be held at #{workshop.location}"

  @doc """
  Formats an email message body for a single workshop announcement.

  Produces a plain-text message suitable for use as a Loops email template
  data variable.
  """
  @spec format_email_message(workshop(), String.t()) :: String.t()
  def format_email_message(workshop, announcement_type) do
    email_message(announcement_type, workshop.status, workshop, format_date(workshop.start_date))
  end

  defp email_message("created", "planned", workshop, date),
    do:
      "New Workshop Being Planned: #{workshop.title} on #{date} at #{workshop.location}. Head to \"My Workshops\" to express your interest!"

  defp email_message("created", "published", workshop, date),
    do:
      "Registration Now Open: #{workshop.title} on #{date} at #{workshop.location}. Head to \"My Workshops\" to register!"

  defp email_message("created", _status, workshop, date),
    do: "Workshop Update: #{workshop.title} on #{date} at #{workshop.location}"

  defp email_message("status_changed", "published", workshop, date),
    do:
      "Registration Now Open: #{workshop.title} on #{date} at #{workshop.location}. Head to \"My Workshops\" to register!"

  defp email_message("status_changed", "cancelled", workshop, date),
    do: "Cancelled Workshop: #{workshop.title} scheduled for #{date} has been cancelled."

  defp email_message("status_changed", _status, workshop, date),
    do: "Workshop Status Update: #{workshop.title} on #{date} at #{workshop.location}"

  defp email_message("time_changed", _status, workshop, date),
    do: "Schedule Change: #{workshop.title} is now scheduled for #{date} at #{workshop.location}."

  defp email_message("location_changed", _status, workshop, date),
    do: "Location Change: #{workshop.title} on #{date} will now be held at #{workshop.location}."

  @doc """
  Formats a datetime for display in messages.

  Returns a human-readable date string like "January 15, 2024 at 3:00 PM",
  read on the club's Dublin clock: members read it as local time.
  """
  @spec format_date(DateTime.t()) :: String.t()
  def format_date(%DateTime{} = datetime) do
    datetime
    |> ClubCalendar.on_date()
    |> NaiveDateTime.new!(ClubCalendar.time_on(datetime))
    |> Calendar.strftime("%B %d, %Y at %I:%M %p")
  end

  def format_date(datetime) when is_binary(datetime) do
    case DateTime.from_iso8601(datetime) do
      {:ok, dt, _offset} -> format_date(dt)
      {:error, _} -> datetime
    end
  end
end
