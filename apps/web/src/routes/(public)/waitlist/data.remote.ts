import { form } from "$app/server";
import {
	waitlistCreateEntry,
	type WaitlistEntryCreateRequest,
} from "@dhc/api-client";
import beginnersWaitlistSchema, {
	waitlistRegistrationEntries,
} from "#lib/schemas/beginnersWaitlist.js";
import {
	attributeToControls,
	commandResult,
} from "#lib/server/api/command-result.js";
import { apiBaseUrl } from "#lib/server/api-client.js";

// The controls carry Phoenix's field names unchanged.
const attribute = attributeToControls(
	new Map(Object.keys(waitlistRegistrationEntries).map((name) => [name, name])),
);

/**
 * Waitlist submission form. The schema's output is the Phoenix request body,
 * so the validated data is sent unchanged. A refusal is an answer the page
 * shows beside the form, never a thrown error page that loses what was typed.
 *
 * Phoenix answers an email that is already on the waitlist exactly like a new
 * entry (the public endpoint must not reveal who is on it), so there is no
 * duplicate-email branch here: both show the same success message.
 */
export const submitWaitlist = form(beginnersWaitlistSchema, async (data) => {
	const result = await commandResult(
		waitlistCreateEntry({
			baseUrl: apiBaseUrl(),
			body: data satisfies WaitlistEntryCreateRequest,
		}),
		"Something went wrong, please try again later.",
		attribute,
	);
	return result.ok ? { ok: true as const } : result;
});
