import { describe, expect, it } from "vitest";
import {
	offerPronounsLabel,
	orderedOfferPronouns,
} from "#lib/beginners-workshops/offer-pronouns.js";

describe("offer pronouns", () => {
	it("words no limit as null and a limit in display order", () => {
		expect(offerPronounsLabel([])).toBeNull();
		expect(offerPronounsLabel(["they", "she"])).toBe(
			"she/her or they/them pronouns",
		);
	});

	it("orders and de-duplicates the chosen sets", () => {
		expect(orderedOfferPronouns(["they", "she", "they"])).toEqual([
			"she",
			"they",
		]);
	});
});
