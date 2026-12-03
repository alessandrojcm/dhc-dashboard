<!--
	One dot per place: confirmed, pending, then free. It mirrors the Beginners'
	Workshop seat meter's look; ADR 0029 keeps the two domains' components apart.
-->
<script lang="ts">
import { cn } from "#lib/utils.js";

let {
	capacity,
	confirmed,
	pending,
	summary = true,
	class: className,
}: {
	capacity: number;
	confirmed: number;
	pending: number;
	summary?: boolean;
	class?: string;
} = $props();

const free = $derived(Math.max(0, capacity - confirmed - pending));
const cells = $derived(
	Array.from({ length: capacity }, (_, index) =>
		index < confirmed
			? "confirmed"
			: index < confirmed + pending
				? "pending"
				: "free",
	),
);
</script>

<div class={cn("flex flex-col gap-1.5", className)}>
	<div
		class="flex flex-wrap gap-0.5"
		role="img"
		aria-label={`${confirmed} confirmed, ${pending} pending, ${free} free of ${capacity} places`}
	>
		{#each cells as cell, index (index)}
			<span
				class={cn(
					"size-2.5 rounded-sm border",
					cell === "confirmed" && "border-primary bg-primary",
					cell === "pending" && "border-sky-600 bg-sky-200",
					cell === "free" && "border-border bg-background",
				)}
			></span>
		{/each}
	</div>
	{#if summary}
		<p class="text-[11px] text-muted-foreground" aria-hidden="true">
			<strong class="text-foreground">{confirmed}</strong> confirmed
			{#if pending}· <strong class="text-sky-800">{pending}</strong> pending{/if}
			· <strong class="text-foreground">{free}</strong> free of {capacity}
		</p>
	{/if}
</div>
