<!-- What a door says about its check-in window while nobody can be checked in. -->
<script lang="ts">
import { Clock3 } from "@lucide/svelte";

let { text }: { text: string } = $props();
</script>

<p
	class="flex items-center gap-2 rounded-xl bg-secondary/20 px-3 py-2.5 text-sm font-medium"
	data-testid="door-window"
>
	<Clock3 aria-hidden="true" class="size-4 shrink-0" />
	{text}
</p>
