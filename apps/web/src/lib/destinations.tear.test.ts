import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import * as v from "valibot";
import { expect } from "vitest";
import {
	destinationBody,
	destinationValues,
	directionsHref,
} from "./destinations.js";
import { destinationEntries } from "./schemas/fields.js";

const text = gen.constantFrom(
	"",
	" ",
	"Arena, Tymon Park",
	" Hall & Co ",
	"é😀",
);
const placeId = gen.constantFrom("", " ", "ChIJ_place", "place a&b");
const facts = gen.record({
	destinationText: gen.option(text),
	destinationProvider: gen.option(gen.constant("google" as const)),
	destinationPlaceId: gen.option(placeId),
});
const label = gen.option(gen.constantFrom("", "St. Andrew's Hall", "Hub?x=1"));

propTest(
	"a selected place links by Place ID and label only, never by stored text",
	property(facts, label, (workshop, name) => {
		const href = directionsHref(workshop, name);
		const selected =
			workshop.destinationProvider === "google" &&
			Boolean(workshop.destinationPlaceId?.trim());
		if (!href) {
			expect(selected).toBe(false);
			expect(workshop.destinationText?.trim() ?? "").toBe("");
			return;
		}
		const url = new URL(href);
		if (selected) {
			expect(url.searchParams.get("destination_place_id")).toBe(
				workshop.destinationPlaceId!.trim(),
			);
			expect(url.searchParams.get("destination")).toBe(name?.trim() ?? "");
			expect(url.searchParams.has("query")).toBe(false);
		} else {
			expect(url.searchParams.get("query")).toBe(
				workshop.destinationText!.trim(),
			);
		}
	}),
);

propTest(
	"the request body is text or a Place ID, never both, and prefill re-submits the saved destination",
	property(
		facts,
		gen.record({ destination_text: text, destination_place_id: placeId }),
		(workshop, fields) => {
			const body = destinationBody(fields);
			expect(
				body.destinationText !== null && body.destinationPlaceId !== null,
			).toBe(false);
			const round = destinationBody(destinationValues(workshop));
			const savedPlace =
				workshop.destinationProvider === "google"
					? workshop.destinationPlaceId?.trim() || null
					: null;
			expect(round).toEqual(
				savedPlace
					? { destinationText: null, destinationPlaceId: savedPlace }
					: {
							destinationText: workshop.destinationText?.trim() || null,
							destinationPlaceId: null,
						},
			);
		},
	),
);

const graphemes = (s: string) =>
	[...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].length;

propTest(
	"the form accepts a destination exactly when Phoenix's 500-grapheme limit on the trimmed text does",
	property(
		gen.int({ min: 490, max: 510 }),
		gen.constantFrom("a", "é", "😀"),
		gen.bool(),
		(length, unit, padded) => {
			const typed = unit.repeat(length);
			const input = padded ? ` ${typed} ` : typed;
			const accepted = v.safeParse(v.object(destinationEntries), {
				destination_text: input,
			}).success;
			const phoenix = graphemes(input.trim()) <= 500;
			expect(accepted).toBe(phoenix);
		},
	),
);
