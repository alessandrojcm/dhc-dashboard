<script lang="ts">
import type { InactivityReason } from "@dhc/api-client";
import { Badge, type BadgeVariant } from "#lib/components/ui/badge/index.js";
import InactivityReasonBadge from "./inactivity-reason-badge.svelte";
import type { MemberStatus } from "./member-table.types";

type Props = {
	status: MemberStatus;
	/** Shown beside an inactive status; Phoenix sends it only then. */
	inactivityReason?: InactivityReason | null;
};

const { status, inactivityReason = null }: Props = $props();

const statusPresentation = {
	active: {
		label: "Active",
		variant: "default",
		dotClass: "bg-primary-foreground",
	},
	paused: {
		label: "Paused",
		variant: "secondary",
		dotClass: "bg-secondary-foreground",
	},
	inactive: {
		label: "Inactive",
		variant: "destructive",
		dotClass: "bg-white",
	},
} satisfies Record<
	MemberStatus,
	{ label: string; variant: BadgeVariant; dotClass: string }
>;

const presentation = $derived(statusPresentation[status]);
</script>

<span class="inline-flex flex-wrap items-center gap-1.5">
	<Badge variant={presentation.variant} class="gap-1.5 px-2.5 py-1">
		<span
			class={["size-1.5 rounded-full", presentation.dotClass]}
			aria-hidden="true"
		></span>
		{presentation.label}
	</Badge>
	{#if status === "inactive"}
		<InactivityReasonBadge reason={inactivityReason} />
	{/if}
</span>
