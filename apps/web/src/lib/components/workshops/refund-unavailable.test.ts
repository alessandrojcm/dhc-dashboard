import { expect, it } from "vitest";
import { refundUnavailableSentence } from "./refund-unavailable.js";

it.each([
	["registration_not_found", "This registration no longer exists."],
	["already_refunded", "This registration has already been refunded."],
	["workshop_finished", "This workshop has finished."],
	["not_paid", "No payment has been recorded for this registration."],
	["deadline_passed", "The refund deadline has passed."],
	["already_requested", "A refund has already been requested."],
	[null, "A refund is not available."],
] as const)("explains %s", (reason, sentence) => {
	expect(refundUnavailableSentence(reason)).toBe(sentence);
});
