/**
 * Wording for a Member's Inactivity Reason: why an inactive Member has no
 * club access. Phoenix derives the reason from Stripe and sends it only for
 * inactive Members; this module only words it. Do not call it "lapsed":
 * that word belongs to Intakes.
 */
import type { InactivityReason } from "@dhc/api-client";

export const INACTIVITY_REASONS = [
	"cancelled",
	"payment_failed",
	"unknown",
] as const satisfies readonly InactivityReason[];

const LABELS = {
	cancelled: "Cancelled",
	payment_failed: "Payment failed",
	unknown: "Reason unknown",
} satisfies Record<InactivityReason, string>;

const DESCRIPTIONS = {
	cancelled: "Chose to leave: cancelled their membership.",
	payment_failed: "Stripe could not collect payment after its retries.",
	unknown: "Stripe does not say why this membership ended.",
} satisfies Record<InactivityReason, string>;

export function inactivityReasonLabel(reason: InactivityReason): string {
	return LABELS[reason];
}

export function inactivityReasonDescription(reason: InactivityReason): string {
	return DESCRIPTIONS[reason];
}

/** A compact status for a single pill, e.g. `inactive · payment failed`. */
export function inactiveStatusLabel(reason: InactivityReason | null): string {
	return reason ? `inactive · ${LABELS[reason].toLowerCase()}` : "inactive";
}
