defmodule DhcWeb.BeginnersWorkshopsHTTP do
  @moduledoc """
  Input mapping and the problem fallback for the Beginners' Workshops HTTP
  slices (ALE-378). Controllers declare
  `action_fallback DhcWeb.BeginnersWorkshopsHTTP` and pass the boundary's
  result through `respond/4`.

  A refused `schedule_workshop` names the workshop it failed on; `respond/4`
  turns that into dotted `fields` keys (`workshops.<index>.<field>`) so the
  dashboard can put the message under the right row.
  """
  import Plug.Conn
  import Phoenix.Controller

  alias DhcWeb.Problem

  # Public camelCase request field → internal attribute.
  @fields %{
    "venue" => "venue",
    "date" => "date",
    "startTime" => "start_time",
    "endTime" => "end_time",
    "capacity" => "capacity",
    "feeCents" => "fee_cents",
    "paymentCutoffDate" => "payment_cutoff_date",
    "paymentCutoffTime" => "payment_cutoff_time",
    "contactFromDate" => "contact_from",
    "paymentWindowDays" => "payment_window_days",
    "offerPronouns" => "offer_pronouns",
    "destinationText" => "destination_text",
    "destinationPlaceId" => "destination_place_id",
    "coachPrincipalId" => "coach_principal_id",
    "assistantPrincipalIds" => "assistant_principal_ids"
  }

  @internal_to_public Map.new(@fields, fn {public, internal} -> {internal, public} end)
                      |> Map.put("payment_cutoff", "paymentCutoffDate")

  # The field a named refusal is about.
  @reason_fields %{
    start_in_past: "date",
    invalid_end_time: "endTime",
    end_time_already_set: "endTime",
    invalid_payment_cutoff: "paymentCutoffDate",
    invalid_contact_from: "contactFromDate",
    contact_from_locked: "contactFromDate",
    fee_locked: "feeCents",
    capacity_below_taken: "capacity",
    not_a_coach: "coachPrincipalId",
    not_a_member: "assistantPrincipalIds",
    email_on_waitlist: "email",
    email_is_principal: "email",
    email_has_pending_invitation: "email",
    invalid_note: "note",
    invalid_reason: "reason",
    refund_choice_required: "refund",
    invalid_refund_choice: "refund",
    invalid_payment_reference: "paymentIntentId",
    invalid_correction: "to",
    venue_changed: "venue"
  }

  use DhcWeb.Problem,
    reasons: %{
      not_found: {404, "Beginners' Workshop not found"},
      after_finalisation: {409, "This workshop's attendance is final; it can no longer change"},
      already_cancelled: {409, "This workshop is cancelled"},
      venue_changed:
        {409, "The venue changed while you were editing; reopen the workshop and try again"},
      invalid_reason: {422, "Keep the reason under 500 characters"},
      contact_from_locked:
        {409, "The first offer round has gone out, so the date offers start can no longer change"},
      fee_locked: {409, "People have been contacted at this fee, so it can no longer change"},
      capacity_below_taken:
        {409,
         "Capacity can't go below the places already paid for or reserved by people paying now"},
      invalid_workshop: {422, "Check the workshop details"},
      start_in_past: {422, "The workshop must start in the future"},
      invalid_end_time: {422, "The end time must be later than the start time on the same day"},
      end_time_already_set: {409, "This workshop already has an end time; reschedule it instead"},
      invalid_payment_cutoff: {422, "The payment deadline must be before the workshop starts"},
      invalid_contact_from: {422, "Offers must start on or before the payment deadline"},
      no_workshops: {422, "Add at least one workshop"},
      invalid_staff: {422, "Check the Staff"},
      not_a_coach: {422, "The coach must be a Member with the coach role"},
      not_a_member: {422, "Assistants must be active Members"},
      staff_conflict: {409, "The Staff changed at the same time; try again"},
      too_many_workshops: {422, "Schedule at most 20 workshops at once"},
      # Fast-track (ALE-384).
      person_not_found: {404, "Waitlist person not found"},
      open_intake: {409, "This person already has an open workshop place"},
      not_eligible:
        {409,
         "Only someone waiting, or removed in the last 3 months, can be added to this workshop"},
      after_cutoff:
        {409,
         "Payment is closed for this workshop, so only people with a workshop credit can be added"},
      email_on_waitlist: {409, "This email is already on the Waitlist; search for them instead"},
      email_is_principal: {409, "This email belongs to a Member or former Member"},
      email_has_pending_invitation: {409, "This email already has a pending Invitation"},
      invalid_payload: {422, "Check the person's details"},
      # Refund follow-ups (ALE-382).
      refund_not_found: {404, "Refund not found"},
      refund_not_failed: {409, "Only a failed refund can be retried or recorded as manual"},
      refund_followed_up: {409, "This failed refund was already retried or recorded as manual"},
      already_requested: {409, "This payment already has a refund in progress or completed"},
      # Door check-in (ALE-390).
      check_in_not_open: {409, "Check-in opens an hour before the workshop starts"},
      check_in_closed: {409, "Check-in has closed for this workshop"},
      not_paid: {409, "Only people who have paid can be checked in"},
      # Attendance Finalisation (ALE-391).
      payment_in_progress:
        {409, "Someone is still paying; finish the workshop once their payment ends"},
      # Invitation handoff (ALE-392).
      not_finalised: {409, "Invitations go out once the workshop's attendance is final"},
      not_attended: {409, "Only people who attended can be invited"},
      already_invited: {409, "This person has already been sent an Invitation"},
      already_joined: {409, "This person has already joined the club"},
      not_invitable: {409, "This person can no longer be invited"},
      incomplete_details:
        {422, "This person's Waitlist details are incomplete, so no Invitation can be sent"},
      concurrent_change: {409, "Something changed at the same time; try again"},
      # Console Intake commands (ALE-386).
      intake_not_found: {404, "This person has no place in this workshop"},
      already_paid:
        {409, "This person has paid; defer, cancel with refund or withdraw them instead"},
      intake_closed: {409, "This workshop place is already closed"},
      invalid_note: {422, "Keep the note under 500 characters"},
      # Cancel with refund and withdraw (ALE-387).
      intake_not_paid:
        {409,
         "Only a paid workshop place can be cancelled with a refund or deferred; decline or withdraw instead"},
      nothing_to_refund: {409, "There is no Stripe payment to refund for this workshop place"},
      refund_choice_required: {422, "Choose whether to refund or forfeit their fee"},
      invalid_refund_choice: {422, "Refund must be true or false"},
      # Carried Fees (ALE-388).
      no_carried_fee: {409, "This person holds no workshop credit"},
      carried_fee_not_found: {404, "This person has never held a workshop credit"},
      full: {409, "Every place is taken; the workshop credit stays held"},
      payment_not_found: {409, "The payment for this workshop place can't be found"},
      invalid_ids: {422, "Select at most 100 people at once"},
      # Carried Fee refunds and forfeits (ALE-389).
      fee_not_refundable:
        {409,
         "Only someone waiting, or removed in the last 3 months, can have a workshop credit refunded"},
      carried_fee_applied:
        {409,
         "This workshop credit paid for a place; cancel that place with a refund or withdraw them instead"},
      carried_fee_not_held:
        {409, "This workshop credit is no longer held, so it can't be forfeited"},
      not_a_carried_fee_refund: {409, "Only a workshop credit's failed refund can be forfeited"},
      payment_not_linked:
        {409,
         "This imported workshop credit isn't linked to its Stripe payment yet; link the payment first"},
      not_imported: {409, "Only an imported workshop credit is linked to a payment by hand"},
      already_linked:
        {409, "This workshop credit is already linked to a different Stripe payment"},
      payment_already_linked:
        {409, "That Stripe payment already belongs to another workshop credit or workshop place"},
      invalid_payment_reference:
        {422, "Enter the Stripe payment's PaymentIntent id (it starts with pi_)"},
      stripe_payment_not_found: {409, "Stripe has no payment with that id"},
      payment_not_succeeded: {409, "That Stripe payment didn't succeed, so it can't be refunded"},
      payment_already_refunded: {409, "That Stripe payment was already refunded in Stripe"},
      stripe_unavailable: {503, "Stripe couldn't be reached; try again in a moment"},
      # Attendance corrections (ALE-393).
      before_finalisation:
        {409, "Attendance can be corrected only once the workshop is finished"},
      not_correctable:
        {409, "Only attended ↔ no-show, or a no-show to deferred, can be corrected"},
      invalid_correction: {422, "Choose attended, no-show or deferred"},
      # Hard delete (ALE-396).
      not_deletable:
        {409, "This person has been invited or has joined, so they can't be deleted here"},
      # Re-offer: offer a place again to someone who missed the payment deadline.
      not_re_offerable:
        {409, "Only someone who missed the payment deadline can be offered their place again"},
      workshop_started: {409, "This workshop has already started"},
      no_free_place:
        {409, "Every place is taken; raise the capacity in Edit workshop to offer one again"}
    },
    fields: @internal_to_public

  def actor(conn), do: {:staff, conn.assigns.current_session.principal.id}

  @doc """
  Runs one boundary command as the session's staff actor and responds with
  `respond/4`: the shared body of the Beginners' Workshop command actions.
  """
  def command(conn, command, template, status \\ :ok) do
    conn
    |> actor()
    |> Dhc.BeginnersWorkshops.execute(command)
    |> respond(conn, template, status)
  end

  @doc "Keeps only the public request vocabulary, renamed to internal keys."
  def attrs(params) when is_map(params) do
    for {public, internal} <- @fields,
        Map.has_key?(params, public),
        into: %{},
        do: {internal, Map.fetch!(params, public)}
  end

  def attrs(_params), do: :invalid

  @doc """
  A `set_staff` request: the whole Staff list. A missing `coachPrincipalId`
  means no coach and missing `assistantPrincipalIds` no assistants.
  """
  def staff_attrs(params) when is_map(params) do
    %{
      "coach_principal_id" => Map.get(params, "coachPrincipalId"),
      "assistant_principal_ids" => Map.get(params, "assistantPrincipalIds", [])
    }
  end

  @doc "The `workshops` list of a schedule request, each entry mapped by `attrs/1`."
  def schedule_attrs(%{"workshops" => workshops}) when is_list(workshops),
    do: {:ok, Enum.map(workshops, &attrs/1)}

  def schedule_attrs(_params), do: {:error, ["workshops must be a list"]}

  @doc "Renders `{:ok, result}`; translates and returns any error to the fallback."
  def respond(result, conn, template, status \\ :ok)

  def respond({:ok, result}, conn, template, status),
    do: conn |> put_status(status) |> render(template, result: result)

  def respond({:error, {:workshop, index, reason}}, _conn, _template, _status),
    do: workshop_error(index, reason)

  def respond({:error, reason}, _conn, _template, _status)
      when is_map_key(@reason_fields, reason),
      do: {:error, reason, %{Map.fetch!(@reason_fields, reason) => [detail(reason)]}}

  def respond(error, _conn, _template, _status), do: error

  defp workshop_error(index, %Ecto.Changeset{} = changeset) do
    fields =
      changeset
      |> Problem.changeset_fields(@internal_to_public)
      |> Map.new(fn {field, messages} -> {"workshops.#{index}.#{field}", messages} end)

    {:error, :invalid_workshop, fields}
  end

  defp workshop_error(index, reason) when is_map_key(@reason_fields, reason),
    do:
      {:error, reason,
       %{"workshops.#{index}.#{Map.fetch!(@reason_fields, reason)}" => [detail(reason)]}}

  defp workshop_error(_index, reason), do: {:error, reason}

  defp detail(reason) do
    {_status, detail} = Map.fetch!(@problem_config.reasons, reason)
    detail
  end
end
