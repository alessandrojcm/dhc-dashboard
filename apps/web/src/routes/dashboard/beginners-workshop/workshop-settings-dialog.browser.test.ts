import type { BeginnersWorkshop } from "@dhc/api-client";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import WorkshopSettingsDialog from "./workshop-settings-dialog.svelte";

function workshop(overrides: Partial<BeginnersWorkshop>): BeginnersWorkshop {
	return {
		id: "6d9e6110-fc8c-4dcf-b64f-db21b20d5140",
		status: "scheduled",
		venue: "St. Andrew's Hall",
		destinationText: null,
		destinationProvider: null,
		destinationPlaceId: null,
		date: "2026-11-14",
		startTime: "18:30",
		endTime: null,
		capacity: 16,
		feeCents: 4000,
		paymentCutoff: "2026-11-11T18:30:00Z",
		paymentCutoffDate: "2026-11-11",
		paymentCutoffTime: "18:30",
		contactFromDate: "2026-10-09",
		contactFromEditable: true,
		paymentWindowDays: 7,
		offerPronouns: [],
		stage: "next_batch_due",
		seats: {
			capacity: 16,
			paid: 3,
			holds: 1,
			free: 12,
			attended: 0,
			noShow: 0,
		},
		alerts: ["unstaffed"],
		staff: { coach: null, assistants: [] },
		...overrides,
	};
}

function offered(form: Element) {
	return [
		...form.querySelectorAll<HTMLInputElement>(
			'input[type="hidden"][name^="offerPronouns"]',
		),
	].map((input) => input.value);
}

test("starts from the saved offer limit and can widen or remove it", async () => {
	const screen = await render(WorkshopSettingsDialog, {
		open: true,
		workshop: workshop({ offerPronouns: ["she"] }),
	});
	const form = screen.getByRole("form", { name: "Workshop settings" });
	await expect.element(form).toBeVisible();

	await expect
		.element(screen.getByRole("checkbox", { name: "she/her" }))
		.toBeChecked();
	await expect
		.element(screen.getByRole("checkbox", { name: "they/them" }))
		.not.toBeChecked();
	expect(offered(form.element())).toEqual(["she"]);

	await userEvent.click(screen.getByRole("checkbox", { name: "they/them" }));
	expect(offered(form.element())).toEqual(["she", "they"]);

	await userEvent.click(screen.getByRole("checkbox", { name: "she/her" }));
	await userEvent.click(screen.getByRole("checkbox", { name: "they/them" }));
	// None ticked sends no input; the schema turns that into "everyone".
	expect(offered(form.element())).toEqual([]);
});
