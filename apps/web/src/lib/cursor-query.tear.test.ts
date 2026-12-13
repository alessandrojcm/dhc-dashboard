import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	PAGE_SIZE_OPTIONS,
	parsePageSize,
	transitionCursorQuery,
} from "./cursor-query.js";

// Several cursor tables share one URL, each under its own key prefix the way
// `createCursorTableUrl` builds it.
const PREFIXES = ["", "invite", "loan"] as const;
const key = (prefix: string, name: string) =>
	prefix ? `${prefix}${name[0]!.toUpperCase()}${name.slice(1)}` : name;
const NAMES = ["q", "cursor", "sort", "direction", "pageSize", "status"];

const value = gen.stringOf(gen.constantFrom(..."ab &=?+%#é10".split("")), {
	maxLength: 6,
});
const url = gen
	.array(
		gen.tuple(gen.constantFrom(...PREFIXES), gen.constantFrom(...NAMES), value),
		{ maxLength: 10 },
	)
	.map((entries) => {
		const params = new URLSearchParams();
		for (const [prefix, name, v] of entries) params.set(key(prefix, name), v);
		return params;
	});

const transition = gen.oneOf(
	gen.tuple(gen.constantFrom(...PREFIXES), value).map(([prefix, cursor]) => ({
		prefix,
		change: { cursorKey: key(prefix, "cursor"), cursor },
	})),
	gen
		.tuple(
			gen.constantFrom(...PREFIXES),
			gen.array(
				gen.tuple(
					gen.constantFrom("q", "sort", "pageSize", "status"),
					gen.option(value),
				),
				{ maxLength: 3 },
			),
		)
		.map(([prefix, updates]) => ({
			prefix,
			change: {
				cursorKey: key(prefix, "cursor"),
				updates: Object.fromEntries(
					updates.map(([name, v]) => [key(prefix, name), v]),
				),
			},
		})),
);

const others = (params: URLSearchParams, prefix: string) => {
	const own = new Set(NAMES.map((name) => key(prefix, name)));
	return [...params.entries()]
		.filter(([k]) => !own.has(k))
		.sort(([a], [b]) => a.localeCompare(b));
};

propTest(
	"a transition on one table never disturbs another table's keys, nor its input",
	property(url, transition, (params, { prefix, change }) => {
		const before = params.toString();
		const next = transitionCursorQuery(params, change);
		expect(params.toString(), "input untouched").toBe(before);
		expect(others(next, prefix), "other tables").toEqual(
			others(params, prefix),
		);
		if ("cursor" in change) {
			expect(next.get(change.cursorKey)).toBe(change.cursor);
		} else {
			expect(next.has(change.cursorKey), "cursor dropped").toBe(false);
			for (const [k, v] of Object.entries(change.updates))
				expect(next.get(k), k).toBe(v);
		}
	}),
);

propTest(
	"parsePageSize reads only its own key and only offered sizes",
	property(url, gen.constantFrom(...PREFIXES), (params, prefix) => {
		const size = parsePageSize(params, key(prefix, "pageSize"), 25);
		expect(PAGE_SIZE_OPTIONS).toContain(size);
		const raw = params.get(key(prefix, "pageSize"));
		if (raw === null) expect(size).toBe(25);
	}),
);
