import "../../../app.css";
import type {
	WorkshopAttendanceUpdateResponse,
	WorkshopAttendee,
	WorkshopSummary,
} from "@dhc/api-client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { stubPhoenix } from "./stub-phoenix.js";
import WorkshopDoor from "./workshop-door.test-wrapper.svelte";

const phoenix = stubPhoenix();
const DARA = "22222222-2222-2222-2222-222222222222";
const NIAMH = "33333333-3333-3333-3333-333333333333";

beforeEach(() => page.viewport(360, 740));
afterEach(() => page.viewport(1280, 900));

function workshop(startDate: string): WorkshopSummary {
	return {
		id: "11111111-1111-1111-1111-111111111111",
		title: "Longsword basics",
		checkInOpensAt: startDate,
		startDate,
		isPublic: true,
		status: "published",
		interestCount: 0,
		pendingRegistrationCount: 0,
		confirmedRegistrationCount: 2,
		registrationCount: 2,
		placesRemaining: 8,
		isAtCapacity: false,
	};
}

function attendee(overrides: Partial<WorkshopAttendee>): WorkshopAttendee {
	return {
		id: DARA,
		status: "confirmed",
		attendanceStatus: "pending",
		amountPaid: 1000,
		currency: "eur",
		registeredAt: "2026-10-01T10:00:00Z",
		participant: {
			type: "external",
			displayName: "Dara Nolan",
			email: "dara@example.test",
		},
		refundEligibility: { eligible: true, reason: null, deadline: null },
		...overrides,
	};
}

const attendees = [
	attendee({}),
	attendee({
		id: NIAMH,
		attendanceStatus: "attended",
		attendanceMarkedAt: "2026-11-14T18:05:00Z",
		participant: {
			type: "member",
			displayName: "Niamh Walsh",
			email: "niamh@example.test",
		},
	}),
];

async function openDoor(startDate = "2026-01-10T13:30:00Z") {
	const onAttendanceUpdated = vi.fn(async () => {});
	const screen = await render(WorkshopDoor, {
		workshop: workshop(startDate),
		attendees,
		refunds: [],
		onAttendanceUpdated,
	});
	return { screen, onAttendanceUpdated };
}

test("one tap checks a person in and reloads the list", async () => {
	phoenix.answer = () =>
		Response.json({
			data: { registrations: [] },
		} satisfies WorkshopAttendanceUpdateResponse);
	const { screen, onAttendanceUpdated } = await openDoor();

	await expect
		.element(screen.getByTestId("door-count"))
		.toHaveTextContent("1 of 2 in");
	expect(screen.getByTestId("door-person").elements()).toHaveLength(1);
	const button = screen.getByRole("button", { name: "Check in Dara Nolan" });
	expect(
		button.element().getBoundingClientRect().height,
	).toBeGreaterThanOrEqual(44);
	expect(document.documentElement.scrollWidth).toBe(360);
	await button.click();

	await vi.waitFor(() => expect(onAttendanceUpdated).toHaveBeenCalledOnce());
	expect(phoenix.requests).toEqual([
		"PATCH /api/workshops/11111111-1111-1111-1111-111111111111/attendance",
	]);
});

test("a refused check-in says why and leaves the button ready", async () => {
	phoenix.answer = () =>
		Response.json(
			{ errors: { detail: "Attendance updates must target active attendees" } },
			{ status: 422 },
		);
	const { screen, onAttendanceUpdated } = await openDoor();
	const button = screen.getByRole("button", { name: "Check in Dara Nolan" });
	await button.click();

	await expect
		.element(
			screen.getByText("Attendance updates must target active attendees"),
		)
		.toBeVisible();
	await expect.element(button).toBeEnabled();
	expect(onAttendanceUpdated).not.toHaveBeenCalled();
});

test("someone already in shows when, and their name opens contact details", async () => {
	const { screen } = await openDoor();
	await screen.getByRole("radio", { name: "In 1" }).click();
	await expect
		.element(screen.getByTestId("door-person"))
		.toHaveTextContent("In 18:05");
	await screen.getByRole("button", { name: /^Niamh Walsh/ }).click();
	await expect
		.element(screen.getByRole("link", { name: "niamh@example.test" }))
		.toHaveAttribute("href", "mailto:niamh@example.test");
	// Phoenix has no way back to "awaiting", so no undo is offered.
	expect(screen.getByRole("button", { name: /^Undo/ }).elements()).toEqual([]);
});

test("before the Workshop starts the door says when check-in opens", async () => {
	const { screen } = await openDoor("2099-01-10T13:30:00Z");
	await expect
		.element(screen.getByTestId("door-window"))
		.toHaveTextContent("Check-in opens Sat 10 Jan, 13:30");
	expect(screen.getByRole("button", { name: /^Check in/ }).elements()).toEqual(
		[],
	);
});
