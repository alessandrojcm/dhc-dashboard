<!--
	ALE-379: a workshop's door view — what assigned Staff get: the header,
	then (ALE-390) door check-in and (ALE-391) Finish. The header follows the
	latest view a door command answers.
-->
<script lang="ts">
import { Users } from "@lucide/svelte";
import { resolve } from "$app/paths";
import WorkshopAlerts from "#lib/components/beginners-workshops/workshop-alerts.svelte";
import {
	stageLabel,
	staffSummary,
} from "#lib/beginners-workshops/presentation.js";
import { formatCivilDate, formatCivilTimeRange } from "#lib/club-calendar.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import type { BeginnersWorkshopDoor } from "@dhc/api-client";
import DoorPage from "#lib/components/door/door-page.svelte";
import DoorCheckIn from "./door-check-in.svelte";

const { data } = $props();
// The load's view, until a door command answers a fresher one.
let workshop = $derived<BeginnersWorkshopDoor>(data.workshop);
</script>

<DoorPage
	backHref={data.canManageWorkshops
		? resolve("/dashboard/beginners-workshop/workshops")
		: resolve("/dashboard/my-beginners-workshops")}
	backLabel={data.canManageWorkshops ? "Workshops" : "My Beginners' Workshops"}
	context="Beginners' Workshop"
	title={`${formatCivilDate(workshop.date)} · ${formatCivilTimeRange(
		workshop.startTime,
		workshop.endTime,
	)}`}
	venue={workshop.venue}
>
	{#snippet aside()}
		<div class="flex flex-col gap-2 lg:items-end">
			<div class="flex flex-wrap items-center gap-2">
				<Badge variant="outline">{stageLabel(workshop.stage)}</Badge>
				<WorkshopAlerts alerts={workshop.alerts} />
			</div>
			<p class="flex items-center gap-2 text-sm">
				<Users class="size-4 text-muted-foreground" />
				{staffSummary(workshop.staff)}
			</p>
		</div>
	{/snippet}

	<DoorCheckIn door={data.workshop} onchange={(next) => (workshop = next)} />
</DoorPage>
