<script lang="ts">
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { formatDublinDayAndTime } from "#lib/club-calendar.js";
import { createMutation } from "@tanstack/svelte-query";
import {
	workshopsCancelRegistrationMutation,
	type Workshop,
} from "@dhc/api-client";
import { CircleCheck, CircleX } from "@lucide/svelte";
import { toast } from "svelte-sonner";
import {
	refundUnavailableSentence,
	type RefundEligibility,
} from "./refund-unavailable.js";

interface Props {
	workshop: Workshop;
	refundEligibility: RefundEligibility;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSuccess: () => void;
}

let { workshop, refundEligibility, open, onOpenChange, onSuccess }: Props =
	$props();

// Phoenix decides whether cancelling refunds the payment, on its own clock.
// The eligibility shown here is what it said when the list was read; the
// toast reports what it actually did.
const cancelRegistrationMutation = createMutation(() => ({
	...workshopsCancelRegistrationMutation(),
	onSuccess: ({ data }) => {
		toast.success(
			data.refundPending
				? "Registration cancelled. Your refund is being processed."
				: "Registration cancelled without a refund.",
		);
		onSuccess();
		onOpenChange(false);
	},
	onError: (error) => {
		toast.error(error.errors?.detail ?? "Failed to cancel registration");
	},
}));

function handleConfirm() {
	cancelRegistrationMutation.mutate({ path: { workshopId: workshop.id } });
}

const isLoading = $derived(cancelRegistrationMutation.isPending);
</script>

<AlertDialog.Root {open} {onOpenChange}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Cancel Registration</AlertDialog.Title>
			<AlertDialog.Description>
				Are you sure you want to cancel your registration for "{workshop.title}"?
			</AlertDialog.Description>
		</AlertDialog.Header>

		<div class="my-4 p-4 rounded-lg bg-muted">
			{#if refundEligibility.eligible}
				<div class="flex items-center gap-2 text-green-600">
					<CircleCheck aria-hidden="true" class="size-5" />
					<span class="font-medium">Refund Eligible</span>
				</div>
				<p class="text-sm text-muted-foreground mt-2">
					Your payment will be refunded to your original payment method.
					{#if refundEligibility.deadline}
						Refunds are available until {formatDublinDayAndTime(
							refundEligibility.deadline,
							{ withYear: true },
						)}.
					{/if}
				</p>
			{:else}
				<div class="flex items-center gap-2 text-red-600">
					<CircleX aria-hidden="true" class="size-5" />
					<span class="font-medium">No Refund Available</span>
				</div>
				<p class="text-sm text-muted-foreground mt-2">
					{refundUnavailableSentence(refundEligibility.reason)} Your registration
					will be cancelled but no refund will be issued.
				</p>
			{/if}
		</div>

		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={isLoading}
				>Keep Registration</AlertDialog.Cancel
			>
			<AlertDialog.Action
				onclick={handleConfirm}
				disabled={isLoading}
				class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
				aria-busy={isLoading}
			>
				{#if isLoading}
					Processing...
				{:else if refundEligibility.eligible}
					Cancel & Refund
				{:else}
					Cancel Registration
				{/if}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
