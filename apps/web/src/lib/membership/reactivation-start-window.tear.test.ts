import { CalendarDate, parseDate } from "@internationalized/date";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import { dublinToday } from "#lib/club-calendar.js";
import {
	isFutureStart,
	MAX_START_DAYS_AHEAD,
	reactivationStartWindow,
} from "#lib/membership/reactivation-start-window.js";

const pad = (n: number) => String(n).padStart(2, "0");

// Instants cluster around UTC midnight (where Dublin and UTC can disagree in
// summer), on month and year ends, in leap and common years, and on the
// clock-change months.
const instant = gen
	.tuple(
		gen.int({ min: 2023, max: 2029 }),
		gen.constantFrom(1, 2, 3, 6, 10, 12),
		gen.int({ min: 1, max: 31 }),
		gen.constantFrom(0, 1, 11, 22, 23),
		gen.constantFrom(0, 1, 30, 59),
	)
	.map(([year, month, day, hour, minute]) => {
		const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
		return new Date(
			`${year}-${pad(month)}-${pad(Math.min(day, last))}T${pad(hour)}:${pad(minute)}:00Z`,
		);
	});

const utcToday = (now: Date) => parseDate(now.toISOString().slice(0, 10));

propTest(
	"the start window begins on the later of Dublin's and UTC's today and ends on UTC today + 366",
	property(instant, (now, cx) => {
		const window = reactivationStartWindow(now);
		const phoenix = utcToday(now);
		const dublin = parseDate(dublinToday(now));
		cx.collect(dublin.compare(phoenix) === 0 ? "same day" : "dublin ahead");

		expect(
			window.earliest.compare(phoenix),
			"earliest >= UTC today",
		).toBeGreaterThanOrEqual(0);
		expect(
			window.earliest.compare(dublin),
			"earliest >= Dublin today",
		).toBeGreaterThanOrEqual(0);
		// The earliest day is one of the two todays, never a day beyond both.
		expect(
			window.earliest.compare(phoenix) === 0 ||
				window.earliest.compare(dublin) === 0,
			"earliest is a today",
		).toBe(true);
		expect(window.latest, "latest is Phoenix's last day").toEqual(
			phoenix.add({ days: MAX_START_DAYS_AHEAD }),
		);
		expect(
			window.earliest.compare(window.latest),
			"non-empty window",
		).toBeLessThan(0);
	}),
);

propTest(
	"isFutureStart agrees with Phoenix's UTC today across the whole window",
	property(instant, gen.int({ min: -2, max: 368 }), (now, offset) => {
		const window = reactivationStartWindow(now);
		const phoenix = utcToday(now);
		const date: CalendarDate = phoenix.add({ days: offset });
		expect(
			isFutureStart(date.toString(), now),
			"future iff after UTC today",
		).toBe(offset > 0);
		// Inside the window, a past start is impossible: every offered day is
		// either UTC today (not future) or later (future).
		if (
			date.compare(window.earliest) >= 0 &&
			date.compare(window.latest) <= 0
		) {
			expect(offset >= 0, "offered days are not in Phoenix's past").toBe(true);
		}
		expect(
			isFutureStart(window.latest.toString(), now),
			"latest is a future start",
		).toBe(true);
		expect(
			isFutureStart(window.earliest.toString(), now),
			"earliest is future only when Dublin is ahead",
		).toBe(window.earliest.compare(phoenix) > 0);
	}),
);

propTest(
	"an empty or impossible start date is never a future start",
	property(
		instant,
		gen.constantFrom("", "2099-02-30", "2099-13-01", "not a date", "2099-1-1"),
		(now, startDate) => {
			expect(isFutureStart(startDate, now), "unreadable").toBe(false);
		},
	),
);
