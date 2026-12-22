<!--
	How old the Discord member list is. The visible age ticks every second, so
	it is not a live region; only a change of state is announced.
-->
<script lang="ts">
import type { DiscordDoctorReport } from "@dhc/api-client";
import { onMount } from "svelte";
import { cn } from "#lib/utils.js";

let {
	isFetching,
	cache,
}: { isFetching: boolean; cache: DiscordDoctorReport["cache"] | undefined } =
	$props();

let now = $state(Date.now());
onMount(() => {
	const interval = window.setInterval(() => {
		now = Date.now();
	}, 1000);
	return () => window.clearInterval(interval);
});

const ageSeconds = $derived.by(() => {
	if (!cache?.fetchedAt) return 0;
	const fetchedAt = Date.parse(cache.fetchedAt);
	return Number.isNaN(fetchedAt)
		? 0
		: Math.max(0, Math.floor((now - fetchedAt) / 1000));
});
const isStale = $derived(
	cache !== undefined && ageSeconds >= (cache.ttlSeconds ?? 0),
);
const announcement = $derived.by(() => {
	if (isFetching) return "Refreshing members…";
	if (!cache) return "Waiting for member data";
	return isStale ? "Member list stale" : "Member list up to date";
});
</script>

<div
	class={cn(
		"flex items-center gap-2 text-sm",
		isStale ? "font-semibold text-destructive" : "text-muted-foreground",
	)}
>
	<span
		class={cn("size-2 rounded-full", isStale ? "bg-destructive" : "bg-primary")}
		aria-hidden="true"
	></span>
	<p>
		{#if isFetching}
			Refreshing members…
		{:else if !cache}
			Waiting for member data
		{:else if isStale}
			Member list stale — fetched {ageSeconds}s ago
		{:else}
			Members fetched {ageSeconds}s ago
		{/if}
	</p>
	<span class="sr-only" role="status">{announcement}</span>
</div>
