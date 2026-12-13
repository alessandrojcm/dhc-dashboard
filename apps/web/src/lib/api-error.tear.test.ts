import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import { apiErrorMessage, apiProblem } from "./api-error.js";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const KEYS = [
	"errors",
	"data",
	"detail",
	"code",
	"fields",
	"__proto__",
	"constructor",
	"values.def-1",
	"name",
];
const key = gen.constantFrom(...KEYS);
const STRINGS = ["", "Not found", "conflict"];
const json: ReturnType<typeof gen.recursive<Json>> = gen.recursive<Json>(
	gen.oneOf(
		gen.constant(null),
		gen.bool(),
		gen.int({ min: -2, max: 2 }),
		gen.constantFrom(...STRINGS),
	),
	(self) =>
		gen.oneOf(
			gen.array(self, { maxLength: 3 }),
			gen.array(gen.tuple(key, self), { maxLength: 4 }).map((entries) => {
				// JSON.parse makes `__proto__` an own key, as a fetched body would.
				const literal = `{${entries.map(([k, val]) => `${JSON.stringify(k)}:${JSON.stringify(val)}`).join(",")}}`;
				const parsed: { [key: string]: Json } = JSON.parse(literal);
				return parsed;
			}),
		),
	{ maxDepth: 4 },
);

propTest(
	"apiProblem never throws and only ever returns the problem's own strings",
	property(json, gen.bool(), (body, wrapped) => {
		const cause = wrapped ? { data: body } : body;
		const problem = apiProblem(cause);
		expect(apiErrorMessage(cause, "fallback")).toBe(
			problem?.detail ?? "fallback",
		);
		if (!problem) return;
		// Every string the generator can produce; anything else was invented.
		const strings: (string | undefined)[] = [undefined, ...STRINGS];
		expect(strings).toContain(problem.detail);
		expect(strings).toContain(problem.code);
		for (const field of problem.fields) {
			expect(KEYS).toContain(field.field);
			for (const message of field.messages) expect(STRINGS).toContain(message);
		}
	}),
);
