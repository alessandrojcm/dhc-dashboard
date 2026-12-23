<!--
	The frame of a door view: the way back, what is on and where, then the
	check-in roster. `aside` holds what one domain adds beside the title.
-->
<script lang="ts">
import type { Snippet } from "svelte";
import { ArrowLeft } from "@lucide/svelte";
import { Button } from "#lib/components/ui/button/index.js";

let {
	backHref,
	backLabel,
	context,
	title,
	venue,
	aside,
	children,
}: {
	backHref: string;
	backLabel: string;
	context: string;
	title: string;
	venue: string;
	aside?: Snippet;
	children: Snippet;
} = $props();
</script>

<div class="flex w-full min-w-0 flex-col gap-4 py-3 sm:gap-6 sm:py-6">
	<header
		class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3"
		data-testid="door-header"
	>
		<div class="min-w-0">
			<Button
				variant="link"
				class="h-11 justify-start gap-1.5 p-0 text-muted-foreground has-[>svg]:px-0"
				href={backHref}
			>
				<ArrowLeft />
				{backLabel}
			</Button>
			<h1 class="font-heading text-2xl leading-tight break-words sm:text-4xl">
				{title}
			</h1>
			<p class="mt-1 text-sm text-muted-foreground sm:text-base">
				{context} · {venue}
			</p>
		</div>
		{@render aside?.()}
	</header>

	{@render children()}
</div>
