<!--
	Door check-in, phone first (ALE-390), shared by the Workshop and Beginners'
	Workshop doors: the "N of M in" counter and progress bar, a name search,
	To arrive / In / All, and one dense list with a Check-in button per person. Tapping a name
	shows `details`. The host owns its read model, its commands and their
	errors; this component owns only what is shown and which person is waiting.
-->
<script lang="ts" generics="Person">
import type { Snippet } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { Check, ChevronDown, Search, Undo2 } from "@lucide/svelte";
import {
	type DoorEntry,
	type DoorFilter,
	doorCount,
	visibleEntries,
} from "#lib/door/roster.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { Progress } from "#lib/components/ui/progress/index.js";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "#lib/components/ui/toggle-group/index.js";

let {
	entries,
	checkIn,
	undoCheckIn,
	noMatchText,
	emptyText,
	notice,
	badges,
	details,
	footer,
}: {
	entries: DoorEntry<Person>[];
	/** Settles once the command is answered; the host reports a refusal. */
	checkIn: (id: string) => Promise<void>;
	/** Absent where a check-in cannot be undone at the door. */
	undoCheckIn?: (id: string) => Promise<void>;
	noMatchText: string;
	emptyText: string;
	/** What the host says about the check-in window, under the counter. */
	notice?: Snippet;
	badges: Snippet<[Person]>;
	details: Snippet<[Person]>;
	footer?: Snippet;
} = $props();

let search = $state("");
let filter = $state<DoorFilter>("to_arrive");
let expanded = $state<string | null>(null);
const pending = new SvelteSet<string>();

const count = $derived(doorCount(entries));
const shown = $derived(visibleEntries(entries, filter, search));
const filters = $derived([
	{ value: "to_arrive", label: `To arrive ${count.total - count.checkedIn}` },
	{ value: "in", label: `In ${count.checkedIn}` },
	{ value: "all", label: "All" },
] as const);
const nobodyShown = $derived.by(() => {
	if (search.trim()) return noMatchText;
	if (count.total === 0) return emptyText;
	return filter === "to_arrive" ? "Everyone's in." : "Nobody in yet.";
});

async function run(command: (id: string) => Promise<void>, id: string) {
	pending.add(id);
	try {
		await command(id);
	} finally {
		pending.delete(id);
	}
}
</script>

<section
	class="grid items-start gap-3 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8"
	aria-label="Check-in"
>
	<div class="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20 lg:gap-4">
		<div class="space-y-2">
			<p class="flex items-baseline gap-1.5 tabular-nums" aria-live="polite">
				<span data-testid="door-count" class="contents">
					<strong class="text-3xl leading-none font-bold lg:text-5xl"
						>{count.checkedIn}</strong
					>
					<span class="text-base text-muted-foreground"
						>{` of ${count.total} in`}</span
					>
				</span>
			</p>
			<Progress
				value={count.checkedIn}
				max={count.total || 1}
				aria-label={count.label}
				class="h-1.5"
			/>
		</div>
		{@render notice?.()}
		<div class="relative">
			<Search
				aria-hidden="true"
				class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
			/>
			<Input
				bind:value={search}
				type="search"
				placeholder="Find a name"
				aria-label="Find a name"
				class="h-11 rounded-xl pl-9 text-base"
				autocomplete="off"
			/>
		</div>
		{#if !search.trim()}
			<!-- Clicking the active item would clear a single ToggleGroup, so an
			     empty value is ignored. -->
			<ToggleGroup
				type="single"
				value={filter}
				onValueChange={(next) => {
					if (next) filter = next as DoorFilter;
				}}
				aria-label="Show"
				class="grid w-full grid-cols-3 gap-1 rounded-xl bg-foreground/5 p-1"
			>
				{#each filters as item (item.value)}
					<ToggleGroupItem
						value={item.value}
						class="h-11 rounded-lg px-2 font-medium text-muted-foreground first:rounded-lg last:rounded-lg hover:bg-transparent hover:text-foreground data-[state=on]:bg-field data-[state=on]:font-semibold data-[state=on]:text-foreground data-[state=on]:shadow-sm"
					>
						{item.label}
					</ToggleGroupItem>
				{/each}
			</ToggleGroup>
		{/if}
	</div>

	<div class="min-w-0">
		<h2 class="sr-only">Attendees</h2>
		{#if shown.length > 0}
			<ul class="divide-y overflow-hidden rounded-2xl border bg-field">
				{#each shown as entry (entry.id)}
					<li data-testid="door-person">
						<div
							class="flex min-h-16 items-center gap-2 py-2 pr-3 pl-1 sm:pr-4"
						>
							<Button
								variant="ghost"
								class="group h-auto min-h-12 min-w-0 flex-1 justify-start gap-3 rounded-lg px-3 py-1.5 text-left whitespace-normal hover:bg-transparent hover:text-foreground"
								aria-expanded={expanded === entry.id}
								onclick={() =>
									(expanded = expanded === entry.id ? null : entry.id)}
							>
								<ChevronDown
									aria-hidden="true"
									class="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-aria-expanded:rotate-0 motion-reduce:transition-none"
								/>
								<span class="min-w-0">
									<span
										class="block text-base leading-snug font-semibold break-words"
										>{entry.name}</span
									>
									<span
										class="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-normal text-muted-foreground empty:hidden"
										>{@render badges(entry.person)}</span
									>
								</span>
							</Button>
							{#if entry.checkedIn !== null}
								<div class="flex shrink-0 flex-col items-end">
									<span
										class="max-w-32 text-right text-sm font-medium text-emerald-800 sm:max-w-none dark:text-emerald-300"
										><Check
											aria-hidden="true"
											class="mr-1 inline size-4 align-text-bottom"
										/>{entry.checkedIn}</span
									>
									{#if undoCheckIn}
										<Button
											size="sm"
											variant="ghost"
											class="min-h-11 text-muted-foreground"
											aria-label={`Undo check-in for ${entry.name}`}
											disabled={pending.has(entry.id)}
											onclick={() => run(undoCheckIn, entry.id)}
											><Undo2 /> Undo</Button
										>
									{/if}
								</div>
							{:else if entry.canCheckIn}
								<Button
									variant="outline"
									class="h-11 shrink-0 rounded-xl border-primary/30 bg-primary/5 px-4 font-semibold text-primary shadow-none hover:bg-primary hover:text-primary-foreground"
									aria-label={`Check in ${entry.name}`}
									disabled={pending.has(entry.id)}
									onclick={() => run(checkIn, entry.id)}>Check in</Button
								>
							{/if}
						</div>
						{#if expanded === entry.id}
							<div
								class="flex flex-col gap-2 pr-4 pb-4 pl-11 text-sm"
								data-testid="door-person-details"
							>
								{@render details(entry.person)}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p
				class="rounded-2xl border border-dashed p-8 text-center text-muted-foreground"
			>
				{nobodyShown}
			</p>
		{/if}

		{@render footer?.()}
	</div>
</section>
