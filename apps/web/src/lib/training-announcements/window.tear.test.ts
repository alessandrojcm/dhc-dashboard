import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	datesSetWindow,
	RETENTION_DAYS,
	retentionHorizon,
	windowAllowed,
} from "./window.js";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = gen.int({
	min: Date.UTC(2024, 0, 1) / DAY,
	max: Date.UTC(2030, 11, 31) / DAY,
});

propTest(
	"a datesSet grid of n days becomes the inclusive window of its first and last day",
	property(dayMs, gen.int({ min: 1, max: 42 }), (start, days) => {
		const from = iso(start * DAY);
		const end = iso((start + days) * DAY);
		const local = (d: string) => {
			const [y, m, day] = d.split("-").map(Number);
			return new Date(y!, m! - 1, day!);
		};
		const expected = { from, to: iso((start + days - 1) * DAY) };
		expect(datesSetWindow(from, end), "strings").toEqual(expected);
		expect(datesSetWindow(`${from}T00:00:00`, `${end}T00:00:00`)).toEqual(
			expected,
		);
		expect(datesSetWindow(local(from), local(end)), "dates").toEqual(expected);
	}),
);

propTest(
	"the horizon is exactly RETENTION_DAYS back and is itself allowed",
	property(dayMs, gen.int({ min: -3, max: 3 }), (today, delta) => {
		const horizon = retentionHorizon(iso(today * DAY));
		expect(horizon).toBe(iso((today - RETENTION_DAYS) * DAY));
		const from = iso((today - RETENTION_DAYS + delta) * DAY);
		expect(windowAllowed(from, horizon)).toBe(delta >= 0);
	}),
);
