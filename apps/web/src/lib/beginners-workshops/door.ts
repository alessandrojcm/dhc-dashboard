/**
 * ALE-390: how the door view words and filters Phoenix's door read model;
 * ALE-391: the Finish button and the finalised summary.
 * The check-in window and who has a seat are Phoenix's judgement
 * (`WorkshopPolicy.check_in_window/2`, `DoorView`); this module only words
 * them for the shared door roster (`#lib/door/roster.js`). Instants are shown on the Europe/Dublin clock.
 */
import type {
	BeginnersWorkshopDoor,
	BeginnersWorkshopDoorPerson,
} from "@dhc/api-client";
import { formatDublinInstant, formatDublinTime } from "#lib/club-calendar.js";
import type { DoorEntry } from "#lib/door/roster.js";

/** The person's own name, `""` once they were anonymised. */
function ownName(person: BeginnersWorkshopDoorPerson): string {
	return [person.firstName, person.lastName].filter(Boolean).join(" ");
}

/** `Ciara Byrne`, or that the person was anonymised. */
export function doorName(person: BeginnersWorkshopDoorPerson): string {
	return ownName(person) || "Personal details removed";
}

/**
 * The people as the shared door roster lists them. Check-in is offered to a
 * paid person while Phoenix says the window is open. A search reads only the
 * person's own name, never the placeholder shown for an anonymised person, so
 * "removed" does not find everyone anonymised.
 */
export function doorEntries(
	door: BeginnersWorkshopDoor,
): DoorEntry<BeginnersWorkshopDoorPerson>[] {
	return door.people.map((person) => ({
		id: person.id,
		name: doorName(person),
		searchText: ownName(person),
		checkedIn: person.checkedIn ? checkedInLine(person.checkedIn) : null,
		canCheckIn: door.checkIn.window === "open" && person.state === "paid",
		person,
	}));
}

/** What the door says about the check-in window, or `null` while it is open. */
export function windowNotice(door: BeginnersWorkshopDoor): string | null {
	switch (door.checkIn.window) {
		case "open":
			return null;
		case "before":
			return `Check-in opens ${formatDublinInstant(door.checkIn.opensAt)}`;
		case "closed":
			return "Check-in has closed";
	}
}

/** `In 18:45 · by Aoife Coach`. */
function checkedInLine(
	checkedIn: NonNullable<BeginnersWorkshopDoorPerson["checkedIn"]>,
): string {
	return `In ${formatDublinTime(checkedIn.at)} · by ${checkedIn.by}`;
}

/** A `tel:` link for a phone number as typed (spaces and punctuation dropped). */
export function telHref(phone: string): string {
	return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/**
 * Who becomes a no-show if the workshop finishes now: every paid person not
 * checked in (Phoenix decides it again under its lock).
 */
export function willNoShow(
	door: BeginnersWorkshopDoor,
): BeginnersWorkshopDoorPerson[] {
	return door.people.filter(
		(person) => person.state === "paid" && !person.checkedIn,
	);
}

/** Whether the door offers Finish: scheduled, and check-in has opened. */
export function canFinish(door: BeginnersWorkshopDoor): boolean {
	return door.status === "scheduled" && door.checkIn.window !== "before";
}

/** `Finish workshop (2 will be no-show)`. */
export function finishLabel(door: BeginnersWorkshopDoor): string {
	return `Finish workshop (${willNoShow(door).length} did not attend)`;
}

/**
 * The finalised summary: `Finalised Sat 14 Nov, 20:05 by Aoife Coach` (or
 * `automatically at the end of the day`) and `12 attended · 2 no-show`.
 */
export type FinalisedSummary = { title: string; outcome: string };

export function finalisedSummary(
	finalisation: NonNullable<BeginnersWorkshopDoor["finalisation"]>,
): FinalisedSummary {
	const by = finalisation.by
		? `by ${finalisation.by}`
		: "automatically at the end of the day";
	return {
		title: `Attendance confirmed ${formatDublinInstant(finalisation.at)} ${by}`,
		outcome: `${finalisation.attended} attended · ${finalisation.noShow} did not attend`,
	};
}
