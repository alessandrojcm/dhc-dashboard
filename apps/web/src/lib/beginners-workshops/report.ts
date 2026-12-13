// ALE-397: wording for the Dashboard tab's Beginners' Workshop report. Pure;
// every figure is Phoenix's (`GET /api/beginners-workshops/report`), so
// nothing here computes a count or a rate, it only says them.
import type {
	BeginnersWorkshopReportCarriedFees,
	BeginnersWorkshopReportExitsAfterPaying,
	BeginnersWorkshopReportExitsBeforePaying,
	BeginnersWorkshopReportGroup,
	BeginnersWorkshopReportOutcome,
	BeginnersWorkshopReportRate,
} from "@dhc/api-client";
import { formatFee } from "#lib/beginners-workshops/presentation.js";

const NONE = "—";
const percent = new Intl.NumberFormat("en-IE", {
	style: "percent",
	maximumFractionDigits: 0,
});
const decimal = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 1 });

/** A rate as a percentage; `—` when nobody could take the step (or cancelled). */
export function formatRate(rate: BeginnersWorkshopReportRate | undefined) {
	return rate === null || rate === undefined ? NONE : percent.format(rate);
}

/** A count of days: `1 day`, `20.5 days`, `—` when there is nothing to measure. */
export function formatDays(days: number | null): string {
	if (days === null) return NONE;
	// The unit agrees with the figure as printed: 1.04 reads `1 day`.
	const figure = decimal.format(days);
	return `${figure} ${figure === "1" ? "day" : "days"}`;
}

/** A plain figure, `—` when there is nothing to measure. */
export function formatFigure(value: number | null): string {
	return value === null ? NONE : decimal.format(value);
}

/** `2 · 22%`: an exit count beside its rate (the count alone when there is no rate). */
export function countWithRate(
	count: number,
	rate: BeginnersWorkshopReportRate,
): string {
	return rate === null ? String(count) : `${count} · ${formatRate(rate)}`;
}

/** The outstanding Carried Fees' footnote: total originally paid, unlinked ones named. */
export function carriedFeesNote(fees: BeginnersWorkshopReportCarriedFees) {
	const total = `${formatFee(fees.totalPaidCents)} originally paid`;
	return fees.unlinked > 0
		? `${total} · ${fees.unlinked} missing the original payment record`
		: total;
}

/** `Batch 2` or `Fast-tracks`. */
export function groupLabel(group: BeginnersWorkshopReportGroup): string {
	return group.kind === "batch"
		? `Offer round ${group.number}`
		: "Added by staff";
}

/** What the exits before paying were made of, skipping empty kinds. */
export function exitsBeforePayingDetail({
	declined,
	lapsed,
	returned,
}: BeginnersWorkshopReportExitsBeforePaying): string {
	return detail([
		[declined, "declined"],
		[lapsed, "missed the deadline"],
		[returned, "back on the waitlist"],
	]);
}

/** What the exits after paying were made of, skipping empty kinds. */
export function exitsAfterPayingDetail({
	deferred,
	cancelledRefunded,
	withdrawn,
}: BeginnersWorkshopReportExitsAfterPaying): string {
	return detail([
		[deferred, "moved to a later workshop"],
		[cancelledRefunded, "cancelled with refund requested"],
		[withdrawn, "withdrawn"],
	]);
}

/** How the people offered a place were offered it, skipping empty kinds. */
export function contactedDetail({
	batch,
	fastTrack,
}: Pick<BeginnersWorkshopReportOutcome["contacted"], "batch" | "fastTrack">) {
	return detail([
		[batch, "automatic"],
		[fastTrack, "added by staff"],
	]);
}

/** Who attended and who did not, skipping empty kinds. */
export function attendanceDetail({
	attended,
	noShow,
}: Pick<BeginnersWorkshopReportOutcome["attendance"], "attended" | "noShow">) {
	return detail([
		[attended, "attended"],
		[noShow, "did not attend"],
	]);
}

/** Attendees not yet members, skipping empty kinds. */
export function afterAttendingDetail({
	invitable,
	invitedNotJoined,
}: BeginnersWorkshopReportOutcome["afterAttending"]) {
	return detail([
		[invitable, "ready to invite"],
		[invitedNotJoined, "invited, not yet joined"],
	]);
}

/** One offer round on a line (the phone layout), skipping empty outcomes. */
export function groupDetail(group: BeginnersWorkshopReportGroup): string {
	return [
		`${group.contacted} contacted`,
		detail([
			[group.paidInWindow, "paid within reply period"],
			[group.paidLater, "paid later"],
			[group.declined, "declined"],
			[group.unpaidAtCutoff, "unpaid at deadline"],
		]),
	]
		.filter(Boolean)
		.join(" · ");
}

function detail(parts: [number, string][]): string {
	return parts
		.filter(([count]) => count > 0)
		.map(([count, label]) => `${count} ${label}`)
		.join(" · ");
}
