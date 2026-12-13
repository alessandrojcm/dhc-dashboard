import type { BeginnersWorkshopDoorPerson } from "@dhc/api-client";
import { describe, expect, it } from "vitest";
import { doorName, visiblePeople } from "./door.js";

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

describe("visiblePeople search", () => {
	const anonymised = person("gone", null, null);
	const ciara = person("ciara", "Ciara", "Byrne");

	it("searches the person's own name, not the anonymised placeholder", () => {
		expect(doorName(anonymised)).toBe("Personal details removed");
		expect(visiblePeople([anonymised, ciara], "all", "removed")).toEqual([]);
		expect(visiblePeople([anonymised, ciara], "all", "ciara b")).toEqual([
			ciara,
		]);
	});
});
