import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { InventoryOperatorItemValue } from "@dhc/api-client";
import { expect } from "vitest";
import {
	decodePropertyDraft,
	draftInput,
	encodePropertyDraft,
	formatPropertyValue,
	type PropertyDraft,
	sameDraft,
	withDraftInput,
} from "./property-values.js";

const definitionId = gen.constantFrom("def-a", "def-b", "def-c", "def-d");
const draftValue = gen.oneOf(
	gen.constant(null),
	gen.bool(),
	gen.string({ maxLength: 6 }),
	gen.constantFrom("1.50", "-0.5", "Black", "true", "false", ""),
);
const draft = gen
	.array(gen.tuple(definitionId, draftValue), { maxLength: 5 })
	.map((entries): PropertyDraft => Object.fromEntries(entries));

/** The same draft with its keys reordered and nulls added or dropped. */
const reshuffled = (d: PropertyDraft, flip: boolean[]) => {
	const entries = Object.entries(d).filter(
		([, value], i) => value !== null || flip[i % flip.length] !== false,
	);
	const extra = flip[0] ? [["def-z", null] as const] : [];
	return Object.fromEntries([...entries.reverse(), ...extra]);
};

propTest(
	"the hidden input round-trips a draft",
	property(draft, (d) => {
		expect(decodePropertyDraft(encodePropertyDraft(d))).toEqual(d);
	}),
);

propTest(
	"sameDraft is reflexive and symmetric, and ignores key order and nulls",
	property(
		draft,
		draft,
		gen.array(gen.bool(), { minLength: 1, maxLength: 4 }),
		(a, b, flip) => {
			expect(sameDraft(a, a), "reflexive").toBe(true);
			expect(sameDraft(a, b), "symmetric").toBe(sameDraft(b, a));
			expect(sameDraft(a, reshuffled(a, flip)), "order and nulls").toBe(true);
		},
	),
);

propTest(
	"a control's input reads back as typed",
	property(
		draft,
		definitionId,
		gen.oneOf(
			gen.tuple(
				gen.constant("boolean" as const),
				gen.constantFrom("", "true", "false"),
			),
			gen.tuple(
				gen.constantFrom("text" as const, "decimal" as const),
				gen.string({ maxLength: 6 }),
			),
		),
		(d, id, [valueType, input]) => {
			const next = withDraftInput(d, { id, valueType }, input);
			expect(draftInput(next, id)).toBe(input);
		},
	),
);

const decimal = gen
	.tuple(
		gen.bool(),
		gen.stringOf(gen.constantFrom(..."0123456789".split("")), {
			minLength: 1,
			maxLength: 4,
		}),
		gen.option(
			gen.stringOf(gen.constantFrom(..."0059".split("")), {
				minLength: 1,
				maxLength: 3,
			}),
		),
	)
	.map(
		([negative, whole, fraction]) =>
			`${negative ? "-" : ""}${whole}${fraction === null ? "" : `.${fraction}`}`,
	);

propTest(
	"a formatted decimal is the same number, written without trailing zeros",
	property(decimal, (raw) => {
		const value: InventoryOperatorItemValue = {
			definitionId: "def-weight",
			definitionLabel: "Weight",
			valueType: "decimal",
			decimal: raw,
			text: null,
			boolean: null,
			optionId: null,
			optionLabel: null,
			identifyingPosition: null,
		};
		const formatted = formatPropertyValue(value);
		expect(Number(formatted)).toBe(Number(raw));
		if (raw.includes(".")) expect(formatted).not.toMatch(/\.\d*0$|\.$/);
		else expect(formatted).toBe(raw);
	}),
);
