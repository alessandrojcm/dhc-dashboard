import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type {
	BeginnersWorkshopDoor,
	BeginnersWorkshopDoorPerson,
} from "@dhc/api-client";
import { expect } from "vitest";
import { type DoorFilter, visibleEntries } from "#lib/door/roster.js";
import { doorEntries, willNoShow } from "./door.js";
import { formatFee } from "./presentation.js";
import { formatRefundAmount } from "./refunds/wording.js";
import { formatDays, formatFigure } from "./report.js";

const cents = gen.int({ min: 0, max: 10_000_000 });

propTest(
	"a refund amount and a fee say the same euro amount, exact to the cent",
	property(cents, (amount) => {
		const refund = formatRefundAmount(amount, "eur");
		const euros = `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, "0")}`;
		expect(refund).toBe(`€${euros}`);
		expect(formatFee(amount).replaceAll(",", "")).toBe(refund);
	}),
);

propTest(
	"a count of days agrees in number with the figure it prints",
	property(
		gen.oneOf(
			gen.int({ min: 0, max: 30 }),
			gen.int({ min: 0, max: 3000 }).map((n) => n / 100),
		),
		(days) => {
			const text = formatDays(days);
			const figure = formatFigure(days);
			expect(text.startsWith(`${figure} `)).toBe(true);
			expect(text).toBe(`${figure} ${figure === "1" ? "day" : "days"}`);
		},
	),
);

const person = gen
	.record({
		firstName: gen.constantFrom("", "Ciara", "Aoife"),
		lastName: gen.constantFrom("", "Byrne", "Ó Súilleabháin"),
		checkedIn: gen.bool(),
		paid: gen.bool(),
	})
	.map(
		({
			firstName,
			lastName,
			checkedIn,
			paid,
		}): BeginnersWorkshopDoorPerson => ({
			id: `${firstName}-${lastName}-${checkedIn}`,
			firstName: firstName || null,
			lastName: lastName || null,
			pronouns: null,
			state: paid ? "paid" : "attended",
			minor: false,
			medicalConditions: null,
			guardian: null,
			checkedIn: checkedIn ? { at: "2026-11-14T18:30:00Z", by: "Coach" } : null,
		}),
	);

const CHECK_IN = { window: "open", opensAt: "2026-11-14T17:30:00Z" } as const;

const door = (
	people: BeginnersWorkshopDoorPerson[],
): BeginnersWorkshopDoor => ({
	id: "bw-1",
	status: "scheduled",
	venue: "Hall",
	date: "2026-11-14",
	startTime: "18:30",
	endTime: null,
	stage: "check_in_open",
	alerts: [],
	staff: { coach: null, assistants: [] },
	checkIn: CHECK_IN,
	people,
	finalisation: null,
});

const visible = (
	people: BeginnersWorkshopDoorPerson[],
	filter: DoorFilter,
	search: string,
) =>
	visibleEntries(doorEntries(door(people)), filter, search).map(
		(entry) => entry.person,
	);

propTest(
	"the door filters split everyone into to-arrive and in, and a search ignores the filter",
	property(
		gen.array(person, { maxLength: 6 }),
		gen.constantFrom("", " ", "ciara", "BYRNE", "ó s", "removed"),
		gen.constantFrom("to_arrive" as const, "in" as const, "all" as const),
		(people, search, filter) => {
			const toArrive = visible(people, "to_arrive", "");
			const inside = visible(people, "in", "");
			expect(toArrive.length + inside.length).toBe(people.length);
			expect(visible(people, "all", "")).toEqual(people);
			for (const p of willNoShow(door(people))) expect(toArrive).toContain(p);
			if (search.trim()) {
				const found = visible(people, filter, search);
				expect(found).toEqual(
					// Only the person's own name, never the anonymised placeholder.
					people.filter((p) =>
						[p.firstName, p.lastName]
							.filter(Boolean)
							.join(" ")
							.toLocaleLowerCase()
							.includes(search.trim().toLocaleLowerCase()),
					),
				);
			}
		},
	),
);
