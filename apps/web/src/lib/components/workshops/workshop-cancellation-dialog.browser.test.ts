import type {
	Workshop,
	WorkshopRegistrationCancelResponse,
} from "@dhc/api-client";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import { onHostTimeZone } from "#lib/testing/host-time-zone.js";
import type { RefundEligibility } from "./refund-unavailable.js";
import { stubPhoenix } from "./stub-phoenix.js";
import Dialog from "./workshop-cancellation-dialog.test-wrapper.svelte";

onHostTimeZone("America/Los_Angeles");
const phoenix = stubPhoenix();

const workshopId = "11111111-1111-1111-1111-111111111111";
const registrationId = "22222222-2222-2222-2222-222222222222";
const eligible: RefundEligibility = {
	eligible: true,
	reason: null,
	deadline: "2026-10-20T17:30:00Z",
};
const tooLate: RefundEligibility = {
	eligible: false,
	reason: "deadline_passed",
	deadline: "2026-10-20T17:30:00Z",
};

async function open(refundEligibility: RefundEligibility) {
	const workshop: Workshop = {
		id: workshopId,
		title: "Longsword basics",
		description: null,
		location: "Main Hall",
		startDate: "2026-10-23T17:30:00Z",
		endDate: "2026-10-23T19:30:00Z",
		maxCapacity: 10,
		priceMember: 1000,
		priceNonMember: 1500,
		isPublic: false,
		refundDays: 3,
		status: "published",
		interestCount: 0,
		pendingRegistrationCount: 0,
		confirmedRegistrationCount: 1,
		registrationCount: 1,
		placesRemaining: 9,
		isAtCapacity: false,
		currentUserInterest: false,
		currentUserRegistration: {
			id: registrationId,
			status: "confirmed",
			refundEligibility,
		},
	};
	const onSuccess = vi.fn();
	const onOpenChange = vi.fn();
	const screen = await render(Dialog, {
		workshop,
		refundEligibility,
		open: true,
		onSuccess,
		onOpenChange,
	});
	return { screen, onSuccess, onOpenChange };
}

const cancelled = (refundPending: boolean) => () =>
	Response.json({
		data: {
			registration: { id: registrationId, status: "cancelled" },
			refundPending,
		},
	} satisfies WorkshopRegistrationCancelResponse);

test("an eligible member cancels their own registration, never the manager-only refund", async () => {
	phoenix.answer = cancelled(true);
	const { screen, onSuccess, onOpenChange } = await open(eligible);

	await expect
		.element(
			screen.getByText(
				"Refunds are available until Tue, 20 Oct 2026 · 6:30 PM",
				{
					exact: false,
				},
			),
		)
		.toBeVisible();
	await screen.getByRole("button", { name: "Cancel & Refund" }).click();

	await expect
		.element(
			screen.getByText(
				"Registration cancelled. Your refund is being processed.",
			),
		)
		.toBeVisible();
	expect(phoenix.requests).toEqual([
		`DELETE /api/workshops/${workshopId}/registration`,
	]);
	expect(onSuccess).toHaveBeenCalledOnce();
	expect(onOpenChange).toHaveBeenCalledWith(false);
});

test("past the deadline it says why there is no refund, then cancels", async () => {
	phoenix.answer = cancelled(false);
	const { screen } = await open(tooLate);

	await expect
		.element(
			screen.getByText("The refund deadline has passed.", { exact: false }),
		)
		.toBeVisible();
	await screen.getByRole("button", { name: "Cancel Registration" }).click();

	await expect
		.element(screen.getByText("Registration cancelled without a refund."))
		.toBeVisible();
});

test("the toast reports what Phoenix did when the window closed meanwhile", async () => {
	phoenix.answer = cancelled(false);
	const { screen } = await open(eligible);

	await screen.getByRole("button", { name: "Cancel & Refund" }).click();

	await expect
		.element(screen.getByText("Registration cancelled without a refund."))
		.toBeVisible();
});
