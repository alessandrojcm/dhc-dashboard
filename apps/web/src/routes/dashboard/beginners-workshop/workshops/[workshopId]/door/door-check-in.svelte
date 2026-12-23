<!--
	ALE-390: door check-in on the shared door roster, with an inline undo
	naming who checked each person in and when. Tapping a name shows what the
	door needs to know: medical conditions and, for a minor, the Guardian's
	name with a tap-to-call phone. Before the window opens it says when it
	does. Everything shown is Phoenix's door read model; each command answers
	the refreshed view.

	ALE-391: once check-in has opened, a sticky "Finish workshop (N will be
	no-show)" button opens a dialog naming who becomes a no-show; Finish is
	Attendance Finalisation. Afterwards the view shows the finalised summary.
-->
<script lang="ts">
import type { BeginnersWorkshopDoor } from "@dhc/api-client";
import { Baby, CircleCheck, HeartPulse, Phone } from "@lucide/svelte";
import { toast } from "svelte-sonner";
import {
	canFinish,
	doorEntries,
	doorName,
	finalisedSummary,
	finishLabel,
	telHref,
	willNoShow,
	windowNotice,
} from "#lib/beginners-workshops/door.js";
import { intakeStateLabel } from "#lib/beginners-workshops/console.js";
import DoorNotice from "#lib/components/door/door-notice.svelte";
import DoorRoster from "#lib/components/door/door-roster.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import WorkshopDialog from "#lib/components/workshop-dialog.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import {
	checkIn as checkInCommand,
	finishWorkshop as finishWorkshopCommand,
	undoCheckIn as undoCheckInCommand,
} from "./door.remote";

type DoorCommand = (input: {
	id: string;
	intakeId: string;
}) => Promise<
	{ ok: true; data: BeginnersWorkshopDoor } | { ok: false; error: string }
>;

type FinishCommand = (input: {
	id: string;
}) => Promise<
	{ ok: true; data: BeginnersWorkshopDoor } | { ok: false; error: string }
>;

let {
	door,
	checkIn = checkInCommand,
	undoCheckIn = undoCheckInCommand,
	finishWorkshop = finishWorkshopCommand,
	onchange,
}: {
	door: BeginnersWorkshopDoor;
	checkIn?: DoorCommand;
	undoCheckIn?: DoorCommand;
	finishWorkshop?: FinishCommand;
	/** Each refreshed view a command answers (the page header follows it). */
	onchange?: (view: BeginnersWorkshopDoor) => void;
} = $props();

// The latest view: the load's, until a command answers a fresher one.
let view = $derived(door);
let finishOpen = $state(false);
let finishing = $state(false);

const closedNotice = $derived(windowNotice(view));
const open = $derived(view.checkIn.window === "open");
const noShows = $derived(willNoShow(view));
const summary = $derived(
	view.finalisation ? finalisedSummary(view.finalisation) : null,
);

async function run(command: DoorCommand, intakeId: string) {
	try {
		const result = await command({ id: view.id, intakeId });
		if (result.ok) refreshed(result.data);
		else toast.error(result.error);
	} catch {
		toast.error("Could not reach the server. Try again.");
	}
}

function refreshed(next: BeginnersWorkshopDoor) {
	view = next;
	onchange?.(next);
}

async function finish() {
	finishing = true;
	try {
		const result = await finishWorkshop({ id: view.id });
		if (result.ok) {
			refreshed(result.data);
			finishOpen = false;
			toast.success("Workshop finished");
		} else toast.error(result.error);
	} catch {
		toast.error("Could not reach the server. Try again.");
	} finally {
		finishing = false;
	}
}
</script>

<DoorRoster
	entries={doorEntries(view)}
	checkIn={(intakeId) => run(checkIn, intakeId)}
	undoCheckIn={open ? (intakeId) => run(undoCheckIn, intakeId) : undefined}
	noMatchText="No one by that name. No walk-ins."
	emptyText="Nobody has a place yet."
>
	{#snippet notice()}
		{#if summary}
			<div
				class="flex items-start gap-3 rounded-xl border-2 border-emerald-600 bg-emerald-50 p-3 text-sm"
				data-testid="door-finalised"
			>
				<CircleCheck class="mt-0.5 size-5 shrink-0 text-emerald-700" />
				<div class="flex flex-col gap-0.5">
					<p class="font-semibold">{summary.title}</p>
					<p>{summary.outcome}</p>
				</div>
			</div>
		{:else if closedNotice}
			<DoorNotice text={closedNotice} />
		{/if}
	{/snippet}
	{#snippet badges(person)}
		{#if person.pronouns}{person.pronouns}{/if}
		{#if person.minor}<Badge
				variant="outline"
				class="border-violet-600 text-violet-800"><Baby /> Minor</Badge
			>{/if}
		{#if person.medicalConditions}<Badge
				variant="outline"
				class="border-destructive text-destructive"
				><HeartPulse /> Medical</Badge
			>{/if}
		{#if person.state !== "paid"}<Badge variant="secondary"
				>{intakeStateLabel(person.state)}</Badge
			>{/if}
	{/snippet}
	{#snippet details(person)}
		{#if person.medicalConditions}
			<p class="flex gap-2">
				<HeartPulse class="size-4 shrink-0 text-destructive" />
				{person.medicalConditions}
			</p>
		{/if}
		{#if person.minor && person.guardian}
			<p class="flex flex-wrap items-center gap-2">
				<Phone class="size-4 shrink-0" />
				Guardian {person.guardian.name} ·
				<a
					class="font-semibold underline"
					href={telHref(person.guardian.phoneNumber)}
					>{person.guardian.phoneNumber}</a
				>
			</p>
		{:else if person.minor}
			<p class="text-muted-foreground">No Guardian on record.</p>
		{/if}
		{#if !person.medicalConditions && !person.minor}
			<p class="text-muted-foreground">Nothing else to know.</p>
		{/if}
	{/snippet}
	{#snippet footer()}
		{#if canFinish(view)}
			<div
				class="sticky bottom-0 z-10 mt-4 flex justify-end border-t bg-background/95 pt-3 pb-4 backdrop-blur"
			>
				<Button
					variant="outline"
					class="h-12 w-full border-2 text-base md:w-auto md:min-w-64"
					onclick={() => (finishOpen = true)}
				>
					{finishLabel(view)}
				</Button>
			</div>
		{/if}
	{/snippet}
</DoorRoster>

<Dialog.Root bind:open={finishOpen}>
	<WorkshopDialog>
		<Dialog.Header>
			<Dialog.Title>Finish workshop?</Dialog.Title>
			<Dialog.Description
				>Closes check-in and freezes the Staff list. Afterwards only a
				coordinator can correct attendance, one person at a time.</Dialog.Description
			>
		</Dialog.Header>
		<div class="workshop-dialog-body grid gap-5">
			{#if noShows.length}
				<Alert.Root
					class="workshop-dialog-notice workshop-dialog-danger flex flex-col gap-3"
				>
					<p>
						<strong>{noShows.length}</strong> not checked in will become
						<strong>did not attend</strong> (payment kept, removed from the waitlist):
					</p>
					<ul
						class="flex flex-wrap gap-1.5"
						aria-label="People marked as did not attend"
					>
						{#each noShows as person (person.id)}
							<li>
								<Badge
									variant="outline"
									class="border-destructive text-destructive"
									>{doorName(person)}</Badge
								>
							</li>
						{/each}
					</ul>
				</Alert.Root>
			{:else}
				<p class="text-sm">Everyone is checked in.</p>
			{/if}
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (finishOpen = false)}
					>Not yet</Button
				>
				<Button disabled={finishing} onclick={finish}
					>{finishing ? "Finishing…" : "Finish workshop"}</Button
				>
			</Dialog.Footer>
		</div>
	</WorkshopDialog>
</Dialog.Root>
