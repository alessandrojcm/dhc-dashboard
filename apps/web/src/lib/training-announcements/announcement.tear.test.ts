import type { TrainingAnnouncement } from "@dhc/api-client";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	announcementDraft,
	scheduleChanged,
	scheduleRequest,
	type AnnouncementDraft,
} from "./announcement";

const pad = (n: number) => String(n).padStart(2, "0");

const civilDate = gen
	.tuple(
		gen.int({ min: 2024, max: 2028 }),
		gen.constantFrom(1, 2, 3, 10, 12),
		gen.int({ min: 1, max: 31 }),
	)
	.map(([year, month, day]) => {
		const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
		return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
	});
const wallTime = gen
	.tuple(gen.constantFrom(0, 9, 10, 23), gen.constantFrom(0, 1, 30, 59))
	.map(([h, m]) => `${pad(h)}:${pad(m)}`);

/** A schedule Phoenix could return: exactly one of weekday / one-off date. */
const schedule = gen.oneOf(
	gen
		.tuple(gen.int({ min: 1, max: 7 }), wallTime)
		.map(([weekday, time]) => ({ weekday, oneOffDate: null, time })),
	gen
		.tuple(civilDate, wallTime)
		.map(([date, time]) => ({ weekday: null, oneOffDate: date, time })),
);

function row(s: {
	weekday: number | null;
	oneOffDate: string | null;
	time: string;
}): TrainingAnnouncement {
	return {
		id: "11111111-1111-1111-1111-111111111111",
		kind: "roll_call",
		weekday: s.weekday,
		oneOffDate: s.oneOffDate,
		// Phoenix answers `HH:MM:SS`.
		postTime: `${s.time}:00`,
		title: "Roll call",
		message: "Who is coming?",
		mentionEveryone: true,
		enabled: true,
		retired: false,
		firstAttemptedAt: null,
		createdAt: "2026-09-01T10:00:00Z",
		updatedAt: "2026-09-01T10:00:00Z",
	};
}

/** Phoenix's row after it applied `draft`'s schedule request. */
function applied(
	before: TrainingAnnouncement,
	draft: AnnouncementDraft,
): TrainingAnnouncement {
	const body = scheduleRequest(draft);
	return {
		...before,
		weekday: body.weekday ?? null,
		oneOffDate: body.oneOffDate ?? null,
		postTime: `${body.postTime}:00`,
	};
}

propTest(
	"a draft read from any row Phoenix returns has an unchanged schedule",
	property(schedule, civilDate, (s, today) => {
		const announcement = row(s);
		expect(
			scheduleChanged(announcementDraft(announcement, today), announcement),
			"opened draft is unchanged",
		).toBe(false);
	}),
);

propTest(
	"a schedule write lands as the draft's schedule, and only a real edit needs one",
	property(schedule, schedule, civilDate, (from, to, today) => {
		const opened = row(from);
		// The operator edits the opened draft's schedule into `to`.
		const draft: AnnouncementDraft = {
			...announcementDraft(opened, today),
			scheduleType: to.weekday === null ? "one_off" : "weekly",
			...(to.weekday === null
				? { oneOffDate: to.oneOffDate ?? "" }
				: { weekday: to.weekday }),
			postTime: to.time,
		};
		const target = row(to);
		const same =
			opened.weekday === target.weekday &&
			opened.oneOffDate === target.oneOffDate &&
			opened.postTime === target.postTime;
		expect(
			scheduleChanged(draft, opened),
			"changed iff the schedule moved",
		).toBe(!same);
		const landed = applied(opened, draft);
		expect(
			scheduleChanged(draft, landed),
			"no second schedule write after it landed",
		).toBe(false);
		expect(
			scheduleChanged(announcementDraft(landed, today), landed),
			"reopening the landed row is unchanged",
		).toBe(false);
	}),
);
