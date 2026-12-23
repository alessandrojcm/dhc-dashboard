import type {
	BeginnersWorkshopDoor,
	BeginnersWorkshopDoorPerson,
} from "@dhc/api-client";
import { describe, expect, it } from "vitest";
import { visibleEntries } from "#lib/door/roster.js";
import { doorEntries, doorName } from "./door.js";

const person = (
	id: string,
	firstName: string | null,
	lastName: string | null,
): BeginnersWorkshopDoorPerson => ({
	id,
	firstName,
	lastName,
	pronouns: null,
	state: "paid",
	minor: false,
	medicalConditions: null,
	guardian: null,
	checkedIn: null,
});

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
	checkIn: { window: "open", opensAt: "2026-11-14T17:30:00Z" },
	people,
	finalisation: null,
});

const found = (people: BeginnersWorkshopDoorPerson[], search: string) =>
	visibleEntries(doorEntries(door(people)), "all", search).map(
		(entry) => entry.person,
	);

describe("door search", () => {
	const anonymised = person("gone", null, null);
	const ciara = person("ciara", "Ciara", "Byrne");

	it("searches the person's own name, not the anonymised placeholder", () => {
		expect(doorName(anonymised)).toBe("Personal details removed");
		expect(found([anonymised, ciara], "removed")).toEqual([]);
		expect(found([anonymised, ciara], "ciara b")).toEqual([ciara]);
	});
});
