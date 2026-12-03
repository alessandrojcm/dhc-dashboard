/**
 * A Beginners' Workshop's optional offer limit: the pronoun sets whose
 * people its automatic offer rounds may contact. Phoenix owns the matching
 * (`Dhc.BeginnersWorkshops.OfferPronouns`); this module only names the
 * choices and words the summary. An empty list offers to everyone.
 */
import type { BeginnersWorkshopOfferPronouns } from "@dhc/api-client";

export type OfferPronoun = BeginnersWorkshopOfferPronouns[number];

/** Every choice, in Phoenix's display order. */
export const OFFER_PRONOUNS = [
	{ value: "she", label: "she/her" },
	{ value: "he", label: "he/him" },
	{ value: "they", label: "they/them" },
] as const satisfies readonly { value: OfferPronoun; label: string }[];

export const OFFER_PRONOUN_VALUES = OFFER_PRONOUNS.map(({ value }) => value);

/** The chosen sets in display order, without repeats. */
export function orderedOfferPronouns(
	chosen: readonly OfferPronoun[],
): OfferPronoun[] {
	return OFFER_PRONOUN_VALUES.filter((value) => chosen.includes(value));
}

/** "she/her or they/them pronouns", or `null` when everyone is offered. */
export function offerPronounsLabel(
	chosen: readonly OfferPronoun[],
): string | null {
	const labels = OFFER_PRONOUNS.filter(({ value }) =>
		chosen.includes(value),
	).map(({ label }) => label);
	return labels.length ? `${labels.join(" or ")} pronouns` : null;
}
