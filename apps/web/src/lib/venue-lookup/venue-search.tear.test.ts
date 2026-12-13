import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	type LookupResult,
	VENUE_SEARCH_MAX,
	type VenueSelection,
	type VenueSuggestion,
} from "#lib/venue-lookup/venue-lookup.js";
import { VenueSearch } from "#lib/venue-lookup/venue-search.svelte.js";

/**
 * Seeded sequences of typing, debounce ticks, out-of-order lookup answers,
 * choices, dismissals and clears against the real `VenueSearch`, checking
 * the ordering guarantees its moduledoc promises (ALE-439/ALE-442): only the
 * latest search's answer is ever shown, nothing arrives for a search the
 * person abandoned, and only `choose` selects.
 */

type Pending<T> = { input: string; resolve: (answer: LookupResult<T>) => void };

const TEXTS = ["", "  ", "h", "ha", "hall", "x".repeat(VENUE_SEARCH_MAX + 1)];

type Step =
	| { op: "type"; text: string }
	| { op: "tick" }
	| { op: "answerSuggest"; newest: boolean; ok: boolean }
	| { op: "answerResolve"; ok: boolean }
	| { op: "choose" }
	| { op: "dismiss" }
	| { op: "clear" };

const step = gen.oneOf(
	gen.constantFrom(...TEXTS).map((text): Step => ({ op: "type", text })),
	gen.constantFrom<Step>({ op: "tick" }, { op: "choose" }, { op: "dismiss" }),
	gen.constantFrom<Step>({ op: "clear" }),
	gen
		.tuple(gen.bool(), gen.bool())
		.map(([newest, ok]): Step => ({ op: "answerSuggest", newest, ok })),
	gen.bool().map((ok): Step => ({ op: "answerResolve", ok })),
);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

propTest(
	"VenueSearch only ever shows the latest live search's answer and selects only by choice",
	property(gen.array(step, { maxLength: 12 }), async (steps) => {
		const suggests: Pending<VenueSuggestion[]>[] = [];
		const resolves: Pending<VenueSelection>[] = [];
		const selected: string[] = [];
		let chosen: string | undefined;
		const search = new VenueSearch({
			lookup: {
				suggest: (input) =>
					new Promise((resolve) => suggests.push({ input, resolve })),
				resolve: (placeId) =>
					new Promise((resolve) => resolves.push({ input: placeId, resolve })),
			},
			onSelect: (selection) => selected.push(selection.placeId),
			debounceMs: 0,
			newSessionToken: () => "token",
		});

		let shown = "";
		for (const s of steps) {
			switch (s.op) {
				case "type":
					search.input(s.text);
					break;
				case "tick":
					break;
				case "answerSuggest": {
					const next = s.newest ? suggests.pop() : suggests.shift();
					// Each answer names the text it was asked for.
					next?.resolve(
						s.ok
							? { ok: true, data: [{ placeId: next.input, text: next.input }] }
							: { ok: false, error: "lookup failed" },
					);
					break;
				}
				case "answerResolve": {
					const next = resolves.shift();
					next?.resolve(
						s.ok
							? {
									ok: true,
									data: {
										provider: "google",
										placeId: next.input,
										name: next.input,
										address: "",
										attributions: [],
									},
								}
							: { ok: false, error: "gone" },
					);
					break;
				}
				case "choose":
					chosen = search.suggestions[0]?.placeId ?? chosen;
					void search.choose(0);
					break;
				case "dismiss":
					search.dismiss();
					break;
				case "clear":
					search.clear();
					break;
			}
			await settle();

			const typed = search.query.trim();
			const live = typed !== "" && typed.length <= VENUE_SEARCH_MAX;
			if (!live) {
				expect(search.suggestions, "no-suggestions-without-a-search").toEqual(
					[],
				);
				expect(
					["ready", "empty", "searching"].includes(search.status),
					"no-search-status-without-a-search",
				).toBe(false);
			}
			// The previous list may stay up while a new search runs; a list that
			// changes must be the answer for what the input now holds.
			const now = search.suggestions.map((x) => x.placeId).join("|");
			if (now !== shown && now !== "") {
				expect(now, "new-suggestions-answer-current-text").toBe(typed);
			}
			shown = now;
		}
		for (const placeId of selected) {
			expect(placeId, "selects-only-the-chosen-suggestion").toBe(chosen);
		}
	}),
);
