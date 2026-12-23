<!--
	A Workshop's door: the shared door roster over the attendance desk's read.
	Until Phoenix's `checkInOpensAt` the door says when check-in opens and
	offers no button.
	There is no undo: Phoenix has no way back to "awaiting".
-->
<script lang="ts">
import { onMount } from "svelte";
import type {
	WorkshopAttendee,
	WorkshopRefund,
	WorkshopSummary,
} from "@dhc/api-client";
import { Mail } from "@lucide/svelte";
import { formatDublinInstant, formatDublinTime } from "#lib/club-calendar.js";
import DoorNotice from "#lib/components/door/door-notice.svelte";
import DoorRoster from "#lib/components/door/door-roster.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import type { DoorEntry } from "#lib/door/roster.js";
import {
	attendanceBadgeVariant,
	attendanceStatusLabel,
	formatCurrency,
	paymentBadgeVariant,
	paymentStatusLabel,
	refundOf,
} from "./attendee-status.js";
import { createCheckIn } from "./workshop-attendance.svelte.js";

let {
	workshop,
	attendees,
	refunds,
	onAttendanceUpdated,
}: {
	workshop: WorkshopSummary;
	attendees: WorkshopAttendee[];
	refunds: WorkshopRefund[];
	/** Reloads the list; the person's button waits for it. */
	onAttendanceUpdated: () => Promise<void>;
} = $props();

let now = $state(Date.now());
// A door opened before the start turns itself on when check-in opens.
onMount(() => {
	const timer = setInterval(() => (now = Date.now()), 5_000);
	return () => clearInterval(timer);
});

const opensAt = $derived(
	Date.parse(workshop.checkInOpensAt) > now ? workshop.checkInOpensAt : null,
);
const attendance = createCheckIn(
	() => workshop.id,
	() => onAttendanceUpdated(),
);
const entries = $derived(
	attendees.map((attendee): DoorEntry<WorkshopAttendee> => ({
		id: attendee.id,
		name: attendee.participant.displayName,
		searchText: attendee.participant.displayName,
		checkedIn: checkedInLine(attendee),
		canCheckIn: opensAt === null,
		person: attendee,
	})),
);

function checkedInLine(attendee: WorkshopAttendee): string | null {
	if (attendee.attendanceStatus !== "attended") return null;
	return attendee.attendanceMarkedAt
		? `In ${formatDublinTime(attendee.attendanceMarkedAt)}`
		: "In";
}
</script>

<DoorRoster
	{entries}
	checkIn={(id) => attendance.checkIn([id])}
	noMatchText="No one by that name."
	emptyText="Nobody has registered yet."
>
	{#snippet notice()}
		{#if opensAt}
			<DoorNotice text={`Check-in opens ${formatDublinInstant(opensAt)}`} />
		{/if}
	{/snippet}
	{#snippet badges(attendee)}
		{@const refund = refundOf(refunds, attendee.id)}
		{#if attendee.participant.type === "external"}
			<span>External</span>
		{/if}
		{#if attendee.status !== "confirmed" || refund}
			<Badge variant={paymentBadgeVariant(attendee.status, refund)}
				>{paymentStatusLabel(attendee.status, refund)}</Badge
			>
		{/if}
		{#if attendee.attendanceStatus === "noShow" || attendee.attendanceStatus === "excused"}
			<Badge variant={attendanceBadgeVariant(attendee.attendanceStatus)}
				>{attendanceStatusLabel(attendee.attendanceStatus)}</Badge
			>
		{/if}
	{/snippet}
	{#snippet details(attendee)}
		<p>
			{paymentStatusLabel(attendee.status, refundOf(refunds, attendee.id))}
			{#if attendee.amountPaid !== null}
				· {formatCurrency(attendee.amountPaid, attendee.currency)}
			{/if}
		</p>
		{#if attendee.participant.email}
			<a
				class="flex min-h-11 items-center gap-2 font-semibold break-all underline"
				href={`mailto:${attendee.participant.email}`}
			>
				<Mail class="size-4 shrink-0" />
				{attendee.participant.email}
			</a>
		{/if}
	{/snippet}
</DoorRoster>
