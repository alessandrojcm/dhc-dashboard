<script lang="ts">
import { resolve } from "$app/paths";
import { formatDublinDayAndTime } from "#lib/club-calendar.js";
import DoorPage from "#lib/components/door/door-page.svelte";
import WorkshopDoor from "#lib/components/workshops/workshop-door.svelte";
import { createWorkshopAttendance } from "#lib/components/workshops/workshop-attendance.svelte.js";

let { data } = $props();
const attendance = createWorkshopAttendance(() => data.attendeesResponse);
// A failed refresh keeps the last list, so the door stays usable.
const workshop = $derived(
	attendance.workshop ?? data.attendeesResponse.data.workshop,
);
</script>

<svelte:head>
	<title>{workshop.title} door check-in | Dublin HEMA Club</title>
</svelte:head>

<div class="px-4 sm:px-6 lg:px-8">
	<DoorPage
		backHref={resolve("/dashboard/workshops/[id]/attendees", {
			id: workshop.id,
		})}
		backLabel="Attendees"
		context={workshop.startDate
			? formatDublinDayAndTime(workshop.startDate)
			: "Door check-in"}
		title={workshop.title}
		venue={workshop.location || "Location not set"}
	>
		<WorkshopDoor
			{workshop}
			attendees={attendance.attendees}
			refunds={attendance.refunds}
			onAttendanceUpdated={attendance.refresh}
		/>
	</DoorPage>
</div>
