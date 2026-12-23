import {
	workshopsAttendeesQueryKey,
	type WorkshopAttendeesResponse,
} from "@dhc/api-client";
import { QueryClient } from "@tanstack/svelte-query";
import { expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import { stubPhoenix } from "#lib/components/workshops/stub-phoenix.js";
import Page from "./page.test-wrapper.svelte";

const phoenix = stubPhoenix();
const id = "11111111-1111-1111-1111-111111111111";

const attendeesResponse: WorkshopAttendeesResponse = {
	data: {
		workshop: {
			id,
			title: "Longsword basics",
			checkInOpensAt: "2026-10-10T17:00:00Z",
			isPublic: false,
			status: "published",
			interestCount: 0,
			pendingRegistrationCount: 0,
			confirmedRegistrationCount: 0,
			registrationCount: 0,
			placesRemaining: 10,
			isAtCapacity: false,
		},
		attendees: [],
		refunds: [],
	},
};

test("the server's read is not repeated on load, but an invalidation still refetches", async () => {
	phoenix.answer = () => Response.json(attendeesResponse);
	const queryClient = new QueryClient();
	const screen = await render(Page, {
		queryClient,
		data: { session: null, navData: { navMain: [] }, attendeesResponse },
	});

	await expect
		.element(screen.getByRole("heading", { name: "Longsword basics" }))
		.toBeVisible();
	expect(queryClient.isFetching()).toBe(0);
	expect(phoenix.requests).toEqual([]);

	await queryClient.invalidateQueries({
		queryKey: workshopsAttendeesQueryKey({ path: { id } }),
	});
	expect(phoenix.requests).toEqual([`GET /api/workshops/${id}/attendees`]);
});
