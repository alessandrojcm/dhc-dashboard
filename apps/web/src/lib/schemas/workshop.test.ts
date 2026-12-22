import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	BaseWorkshopSchema,
	CreateWorkshopRemoteSchema,
	UpdateWorkshopRemoteSchema,
	movesOntoDublinToday,
	startsDublinToday,
} from "#lib/schemas/workshop.js";

// 00:30 on Wednesday 15 July 2026 in Irish Summer Time, when the UTC date is
// still Tuesday 14 July.
const HALF_PAST_MIDNIGHT_IST = new Date("2026-07-14T23:30:00Z");

describe("startsDublinToday", () => {
	it("judges the start on Dublin's day, not the UTC one", () => {
		// 10:00 Dublin on Wednesday 15 July: today in Dublin.
		expect(
			startsDublinToday(
				new Date("2026-07-15T09:00:00Z"),
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(true);
		// 18:00 Dublin on Tuesday 14 July: the UTC today, but yesterday in Dublin.
		expect(
			startsDublinToday(
				new Date("2026-07-14T17:00:00Z"),
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(false);
	});

	it("reads a start just after Dublin midnight as that Dublin day", () => {
		// 00:15 IST on 16 July is 23:15 UTC on 15 July.
		expect(
			startsDublinToday(
				new Date("2026-07-15T23:15:00Z"),
				new Date("2026-07-16T08:00:00Z"),
			),
		).toBe(true);
	});
});

describe("movesOntoDublinToday", () => {
	// 10:00 and 18:00 Dublin on Wednesday 15 July, and 18:00 on Thursday 16.
	const todayMorning = new Date("2026-07-15T09:00:00Z");
	const todayEvening = new Date("2026-07-15T17:00:00Z");
	const tomorrowEvening = new Date("2026-07-16T17:00:00Z");

	it("refuses a move from another day onto Dublin's today", () => {
		expect(
			movesOntoDublinToday(
				todayEvening,
				tomorrowEvening,
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(true);
	});

	it("lets a workshop already on Dublin's today keep its start", () => {
		expect(
			movesOntoDublinToday(todayEvening, todayEvening, HALF_PAST_MIDNIGHT_IST),
		).toBe(false);
	});

	it("lets a workshop already on Dublin's today move its time within today", () => {
		expect(
			movesOntoDublinToday(todayMorning, todayEvening, HALF_PAST_MIDNIGHT_IST),
		).toBe(false);
	});

	it("allows any move off today", () => {
		expect(
			movesOntoDublinToday(
				tomorrowEvening,
				todayEvening,
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(false);
	});

	it("judges the saved start on Dublin's day, not the UTC one", () => {
		// 23:30 UTC on 14 July is 00:30 Dublin on 15 July: already today, so
		// moving it to the evening is not a move onto today.
		expect(
			movesOntoDublinToday(
				todayEvening,
				new Date("2026-07-14T23:30:00Z"),
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(false);
		// 22:30 UTC on 14 July is 23:30 Dublin on 14 July: yesterday.
		expect(
			movesOntoDublinToday(
				todayEvening,
				new Date("2026-07-14T22:30:00Z"),
				HALF_PAST_MIDNIGHT_IST,
			),
		).toBe(true);
	});
});

describe("BaseWorkshopSchema's today check", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(HALF_PAST_MIDNIGHT_IST);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const workshop = (start: string) => ({
		title: "Longsword basics",
		location: "Main hall",
		workshop_date: new Date(start),
		workshop_end_date: new Date(new Date(start).getTime() + 2 * 3_600_000),
		max_capacity: 12,
		price_member: 10,
		refund_deadline_days: null,
	});

	it("refuses a workshop on Dublin's today at 00:30 summer time", () => {
		const result = v.safeParse(
			BaseWorkshopSchema,
			workshop("2026-07-15T17:30:00Z"),
		);
		expect(result.success).toBe(false);
		expect(result.issues?.[0]?.message).toBe(
			"Workshop cannot be scheduled for today",
		);
	});

	it("accepts a workshop on the UTC today that is already yesterday in Dublin", () => {
		expect(
			v.safeParse(BaseWorkshopSchema, workshop("2026-07-14T20:00:00Z")).success,
		).toBe(true);
	});
});

describe("the workshop form schemas", () => {
	const form = {
		title: "Longsword basics",
		location: "Main hall",
		workshop_date: "2026-10-20T17:30:00.000Z",
		workshop_end_date: "2026-10-20T19:30:00.000Z",
		max_capacity: 12,
		price_member: 10,
	};
	type FormInput = Partial<typeof form> & {
		price_member?: number;
		price_non_member?: number;
		is_public?: "true";
	};
	type Schema =
		| typeof CreateWorkshopRemoteSchema
		| typeof UpdateWorkshopRemoteSchema;
	const issues = (schema: Schema, input: FormInput) =>
		(v.safeParse(schema, input).issues ?? []).map((issue) => [
			v.getDotPath(issue),
			issue.message,
		]);
	const member = ["price_member", "Enter a member price above €0"];
	const nonMember = ["price_non_member", "Enter a non-member price above €0"];

	describe.each([
		["create", CreateWorkshopRemoteSchema],
		["edit", UpdateWorkshopRemoteSchema],
	])("%s", (_name, schema) => {
		it("accepts a members-only workshop with only a member price", () => {
			expect(issues(schema, form)).toEqual([]);
		});

		it.each([0, -1, undefined])("refuses a member price of %s", (price) => {
			expect(issues(schema, { ...form, price_member: price })).toEqual([
				member,
			]);
		});

		it.each([0, undefined])(
			"refuses a public workshop with a non-member price of %s",
			(price) => {
				expect(
					issues(schema, {
						...form,
						is_public: "true",
						price_non_member: price,
					}),
				).toEqual([nonMember]);
			},
		);

		it("refuses an end at or before the start, beside other issues", () => {
			expect(
				issues(schema, {
					...form,
					title: "",
					workshop_end_date: form.workshop_date,
				}),
			).toEqual([
				["title", "Title is required"],
				["workshop_end_date", "End time must be after the start time"],
			]);
		});
	});

	it("does not judge locked prices, which are not submitted", () => {
		const { price_member: _locked, ...rest } = form;
		expect(
			issues(UpdateWorkshopRemoteSchema, { ...rest, is_public: "true" }),
		).toEqual([]);
	});
});
