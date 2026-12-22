import type {
	WorkshopAttendanceUpdateResponse,
	WorkshopAttendee,
	WorkshopRefundResponse,
} from "@dhc/api-client";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import AttendeeManager from "./attendee-manager.test-wrapper.svelte";
import { stubPhoenix } from "./stub-phoenix.js";

const phoenix = stubPhoenix();
const workshopId = "11111111-1111-1111-1111-111111111111";

function attendee(overrides: Partial<WorkshopAttendee> = {}): WorkshopAttendee {
	return {
		id: "22222222-2222-2222-2222-222222222222",
		status: "confirmed",
		attendanceStatus: "pending",
		amountPaid: 1000,
		currency: "eur",
		registeredAt: "2026-10-01T10:00:00Z",
		participant: {
			type: "member",
			displayName: "Dara Nolan",
			email: "dara@example.test",
		},
		refundEligibility: { eligible: true, reason: null, deadline: null },
		...overrides,
	};
}

async function desk(attendees: WorkshopAttendee[]) {
	const onAttendanceUpdated = vi.fn();
	const onRefundProcessed = vi.fn();
	const screen = await render(AttendeeManager, {
		attendees,
		refunds: [],
		workshopId,
		onAttendanceUpdated,
		onRefundProcessed,
	});
	return { screen, onAttendanceUpdated, onRefundProcessed };
}

test("an eligible registration can be refunded", async () => {
	phoenix.answer = () =>
		Response.json(
			{
				data: {
					refund: {
						id: "33333333-3333-3333-3333-333333333333",
						registrationId: attendee().id,
						refundAmount: 1000,
						status: "pending",
						requestedAt: "2026-10-02T10:00:00Z",
						participant: attendee().participant,
					},
				},
			} satisfies WorkshopRefundResponse,
			{ status: 201 },
		);
	const { screen, onRefundProcessed } = await desk([attendee()]);

	await screen.getByRole("button", { name: "Refund", exact: true }).click();
	await screen.getByRole("button", { name: "Confirm refund" }).click();

	await vi.waitFor(() => expect(onRefundProcessed).toHaveBeenCalledOnce());
	expect(phoenix.requests).toEqual([
		`POST /api/workshops/${workshopId}/registrations/${attendee().id}/refund`,
	]);
});

test("an ineligible registration explains why and offers nothing destructive", async () => {
	const { screen } = await desk([
		attendee({
			refundEligibility: {
				eligible: false,
				reason: "deadline_passed",
				deadline: "2026-10-20T17:30:00Z",
			},
		}),
	]);

	await screen.getByRole("button", { name: "Refund", exact: true }).click();

	const dialog = screen.getByRole("alertdialog");
	await expect
		.element(dialog.getByText("The refund deadline has passed."))
		.toBeVisible();
	expect(
		dialog
			.getByRole("button")
			.elements()
			.map((button) => button.textContent?.trim()),
	).toEqual(["Close"]);
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect.element(dialog).not.toBeInTheDocument();
	expect(phoenix.requests).toEqual([]);
});

test("checking in everyone visible closes the dialog once it is saved", async () => {
	phoenix.answer = () =>
		Response.json({
			data: { registrations: [] },
		} satisfies WorkshopAttendanceUpdateResponse);
	const { screen, onAttendanceUpdated } = await desk([attendee()]);

	await screen.getByRole("button", { name: "Check in all visible" }).click();
	await screen.getByRole("button", { name: "Confirm check-in" }).click();

	await expect.element(screen.getByRole("alertdialog")).not.toBeInTheDocument();
	expect(onAttendanceUpdated).toHaveBeenCalledOnce();
});

test("a refused bulk check-in keeps its dialog open", async () => {
	phoenix.answer = () =>
		Response.json(
			{ errors: { detail: "The workshop has not started" } },
			{ status: 422 },
		);
	const { screen, onAttendanceUpdated } = await desk([attendee()]);

	await screen.getByRole("button", { name: "Check in all visible" }).click();
	await screen.getByRole("button", { name: "Confirm check-in" }).click();

	await expect
		.element(screen.getByText("The workshop has not started"))
		.toBeVisible();
	await expect.element(screen.getByRole("alertdialog")).toBeVisible();
	expect(onAttendanceUpdated).not.toHaveBeenCalled();
});
