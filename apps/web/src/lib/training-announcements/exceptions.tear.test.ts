import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	cappedExceptions,
	EXCEPTION_LIST_LIMIT,
	hasDraftErrors,
	overrideSummary,
	validateOverrideDraft,
	validateSuppressionDraft,
} from "./exceptions.js";
import { precedenceRows, PRECEDENCE_ORDER } from "./inspector.js";

const date = gen.constantFrom("", "2026-10-01", "2026-10-08", "2026-11-30");
const copy = gen.constantFrom("", " ", "\n", "Roll call", " Text ");

propTest(
	"a range draft has errors exactly when a date is missing or it runs backwards",
	property(date, date, (fromDate, toDate) => {
		const errors = validateSuppressionDraft({ fromDate, toDate });
		const bad = fromDate === "" || toDate === "" || fromDate > toDate;
		expect(hasDraftErrors(errors)).toBe(bad);
	}),
);

propTest(
	"an override the form accepts always reads as replacing something it actually replaces",
	property(copy, copy, (title, message) => {
		const errors = validateOverrideDraft({
			fromDate: "2026-10-01",
			toDate: "2026-10-01",
			title,
			message,
		});
		const summary = overrideSummary({ title, message });
		if (!hasDraftErrors(errors))
			expect(summary).not.toBe("No replacement copy");
		// The summary only names copy that is there, by the form's blank rule.
		if (summary === "Replaces the title") expect(title.trim()).not.toBe("");
		if (summary === "Replaces the message") expect(message.trim()).not.toBe("");
	}),
);

propTest(
	"the capped list is a prefix and the hidden count makes up the rest",
	property(
		gen.array(gen.int({ min: 0, max: 99 }), { maxLength: 12 }),
		(rows) => {
			const { visible, hidden } = cappedExceptions(rows);
			expect(visible).toEqual(rows.slice(0, EXCEPTION_LIST_LIMIT));
			expect(visible.length + hidden).toBe(rows.length);
		},
	),
);

propTest(
	"precedence rows are the canonical order with at most one decided step",
	property(
		gen.uniqueArray(gen.constantFrom(...PRECEDENCE_ORDER), { maxLength: 5 }),
		gen.option(gen.constantFrom(...PRECEDENCE_ORDER)),
		(chain, decidedBy) => {
			const rows = precedenceRows({ chain, decidedBy });
			expect(rows.map((r) => r.step)).toEqual([...PRECEDENCE_ORDER]);
			expect(rows.filter((r) => r.decided).length).toBe(decidedBy ? 1 : 0);
			for (const r of rows) expect(r.evaluated).toBe(chain.includes(r.step));
		},
	),
);
