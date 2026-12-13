import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	keptContactFrom,
	keptCutoff,
	rescheduleOperation,
	type ScheduleValues,
} from "./reschedule.js";

const pad = (n: number) => String(n).padStart(2, "0");

const civilDate = gen
	.tuple(
		gen.int({ min: 2025, max: 2028 }),
		gen.int({ min: 1, max: 12 }),
		gen.int({ min: 1, max: 31 }),
	)
	.map(([year, month, day]) => {
		const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
		return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
	});
const wallTime = gen
	.tuple(gen.int({ min: 0, max: 23 }), gen.constantFrom(0, 15, 30, 59))
	.map(([h, m]) => `${pad(h)}:${pad(m)}`);

const destination = gen.record({
	destinationText: gen.option(gen.constantFrom("Arena", " Arena ", "Hall", "")),
	destinationProvider: gen.option(gen.constant("google" as const)),
	destinationPlaceId: gen.option(gen.constantFrom("place_a", "place_b", "")),
});

const workshopGen = gen
	.tuple(
		gen.record({
			date: civilDate,
			startTime: wallTime,
			endTime: gen.option(wallTime),
			venue: gen.constantFrom("St. Andrew's Hall", "The Hub"),
			paymentCutoffDate: civilDate,
			paymentCutoffTime: wallTime,
			contactFromDate: civilDate,
		}),
		destination,
	)
	.map(([schedule, facts]) => ({ ...schedule, ...facts }));

type Workshop = Parameters<typeof rescheduleOperation>[0];

const SCHEDULE_FIELDS = [
	"date",
	"startTime",
	"endTime",
	"venue",
	"paymentCutoffDate",
	"paymentCutoffTime",
	"contactFromDate",
] as const satisfies readonly (keyof ScheduleValues)[];

/** The dialog's values when nothing was touched (seconds and padding kept). */
function unchangedValues(workshop: Workshop) {
	return {
		date: workshop.date,
		startTime: `${workshop.startTime}:00`,
		endTime: workshop.endTime ?? "",
		venue: ` ${workshop.venue} `,
		paymentCutoffDate: workshop.paymentCutoffDate,
		paymentCutoffTime: `${workshop.paymentCutoffTime}:00`,
		contactFromDate: workshop.contactFromDate,
		destination_text:
			workshop.destinationProvider === "google" &&
			workshop.destinationPlaceId?.trim()
				? ""
				: (workshop.destinationText ?? ""),
		destination_place_id:
			workshop.destinationProvider === "google"
				? (workshop.destinationPlaceId?.trim() ?? "")
				: "",
	};
}

const destinationEdit = gen.record({
	destination_text: gen.constantFrom("Arena", "Elsewhere", "", " Hall "),
	destination_place_id: gen.constantFrom("", "place_a", "place_c"),
});

propTest(
	"moving any schedule field — payment deadline and offers-start included — is a reschedule, whatever the destination does",
	property(
		workshopGen,
		gen.constantFrom(...SCHEDULE_FIELDS),
		destinationEdit,
		civilDate,
		wallTime,
		(workshop, field, edit, otherDate, otherTime) => {
			const values: ScheduleValues & {
				destination_text: string;
				destination_place_id: string;
			} = { ...unchangedValues(workshop), ...edit };
			switch (field) {
				case "date":
				case "paymentCutoffDate":
				case "contactFromDate":
					if (otherDate === workshop[field]) return;
					values[field] = otherDate;
					break;
				case "startTime":
				case "paymentCutoffTime":
					if (otherTime === workshop[field]) return;
					values[field] = otherTime;
					break;
				case "endTime":
					if (otherTime === workshop.endTime) return;
					values.endTime = otherTime;
					break;
				case "venue":
					values.venue = `${workshop.venue} annex`;
					break;
			}
			expect(rescheduleOperation(workshop, values), field).toBe("reschedule");
		},
	),
);

propTest(
	"with every schedule field kept, the operation is destination exactly when the submitted destination differs from the saved one",
	property(workshopGen, destinationEdit, (workshop, edit) => {
		const values = { ...unchangedValues(workshop), ...edit };
		const placeId = edit.destination_place_id.trim() || null;
		const submitted = placeId
			? { text: null, placeId }
			: { text: edit.destination_text.trim() || null, placeId: null };
		const savedPlace =
			workshop.destinationProvider === "google"
				? workshop.destinationPlaceId?.trim() || null
				: null;
		const saved = savedPlace
			? { text: null, placeId: savedPlace }
			: { text: workshop.destinationText?.trim() || null, placeId: null };
		const differs =
			submitted.text !== saved.text || submitted.placeId !== saved.placeId;
		expect(rescheduleOperation(workshop, values)).toBe(
			differs ? "destination" : "reschedule",
		);
	}),
);

propTest(
	"keptCutoff at the workshop's own start is the saved cutoff",
	property(workshopGen, (workshop) => {
		expect(keptCutoff(workshop, workshop.date, workshop.startTime)).toEqual({
			date: workshop.paymentCutoffDate,
			time: workshop.paymentCutoffTime,
		});
	}),
);

propTest(
	"keptCutoff keeps the same distance before any new start",
	property(workshopGen, civilDate, wallTime, (workshop, date, time) => {
		const minutes = (d: string, t: string) => Date.parse(`${d}T${t}:00Z`);
		const kept = keptCutoff(workshop, date, time);
		expect(minutes(date, time) - minutes(kept.date, kept.time)).toBe(
			minutes(workshop.date, workshop.startTime) -
				minutes(workshop.paymentCutoffDate, workshop.paymentCutoffTime),
		);
	}),
);

propTest(
	"keptContactFrom is never after the cutoff date unless it is today",
	property(
		workshopGen,
		civilDate,
		civilDate,
		civilDate,
		(workshop, date, cutoffDate, today) => {
			const kept = keptContactFrom(workshop, date, cutoffDate, today);
			if (kept !== today) expect(kept <= cutoffDate).toBe(true);
			if (date === workshop.date && workshop.contactFromDate <= cutoffDate)
				expect(kept).toBe(workshop.contactFromDate);
		},
	),
);
