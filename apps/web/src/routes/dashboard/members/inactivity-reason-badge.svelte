<script lang="ts">
import type { InactivityReason } from "@dhc/api-client";
import { Badge } from "#lib/components/ui/badge/index.js";
import {
	inactivityReasonDescription,
	inactivityReasonLabel,
} from "#lib/membership/inactivity-reason.js";

type Props = {
	reason: InactivityReason | null;
};

const { reason }: Props = $props();
</script>

{#if reason}
	<Badge
		variant="outline"
		class="px-2.5 py-1 text-muted-foreground"
		title={inactivityReasonDescription(reason)}
	>
		{inactivityReasonLabel(reason)}
	</Badge>
{/if}
