import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	civilCalendarDate,
	civilIsoDate,
	dublinInstant,
	dublinToday,
	dublinWallClock,
} from "./club-calendar.js";

const pad = (n: number) => String(n).padStart(2, "0");

// Dates cluster on the clock-change weekends (last Sunday of March and of
// October) so the skipped and repeated hours come up often.
const civilDate = gen
	.tuple(
		gen.int({ min: 2024, max: 2030 }),
		gen.constantFrom(1, 3, 10, 12),
		gen.int({ min: 1, max: 31 }),
	)
	.map(([year, month, day]) => {
		const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
		return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
	});
const wallTime = gen
	.tuple(gen.int({ min: 0, max: 3 }), gen.constantFrom(0, 1, 30, 59))
	.map(([h, m]) => `${pad(h)}:${pad(m)}`);

propTest(
	"dublinWallClock(dublinInstant(date, time)) reads the same wall clock, or one hour later in the spring gap",
	property(civilDate, wallTime, (date, time) => {
		const instant = dublinInstant(date, time);
		expect(instant, "instant defined").toBeDefined();
		const back = dublinWallClock(instant!);
		const asked = `${date} ${time}`;
		if (back !== asked) {
			// Only the skipped hour may move, and only forward by an hour.
			const [h, m] = time.split(":").map(Number);
			expect(back, "spring-gap shift").toBe(
				`${date} ${pad(h! + 1)}:${pad(m!)}`,
			);
		}
	}),
);

propTest(
	"dublinToday(now) is the Dublin wall-clock day of now",
	property(gen.int({ min: 1_700_000_000, max: 1_900_000_000 }), (seconds) => {
		const now = new Date(seconds * 1000);
		expect(dublinToday(now)).toBe(
			dublinWallClock(now.toISOString()).slice(0, 10),
		);
	}),
);

propTest(
	"civilIsoDate(civilCalendarDate(date)) round-trips",
	property(civilDate, (date) => {
		expect(civilIsoDate(civilCalendarDate(date))).toBe(date);
	}),
);
