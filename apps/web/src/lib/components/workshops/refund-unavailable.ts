import type { WorkshopAttendee } from "@dhc/api-client";

/** Phoenix's answer to whether a registration can be refunded, and until when. */
export type RefundEligibility = WorkshopAttendee["refundEligibility"];

const SENTENCES = {
	registration_not_found: "This registration no longer exists.",
	already_refunded: "This registration has already been refunded.",
	workshop_finished: "This workshop has finished.",
	not_paid: "No payment has been recorded for this registration.",
	deadline_passed: "The refund deadline has passed.",
	already_requested: "A refund has already been requested.",
} satisfies Record<NonNullable<RefundEligibility["reason"]>, string>;

/** Why a registration cannot be refunded, as a sentence for a person. */
export function refundUnavailableSentence(
	reason: RefundEligibility["reason"],
): string {
	return reason ? SENTENCES[reason] : "A refund is not available.";
}
