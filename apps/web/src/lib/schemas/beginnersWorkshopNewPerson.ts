/**
 * The Fast-track dialog's "add a new person" form. It sits apart from
 * `beginnersWorkshop.ts` because it validates phone numbers: every other
 * Beginners' Workshop form would otherwise download libphonenumber.
 */
import type { WaitlistEntryCreateRequest } from "@dhc/api-client";
import * as v from "valibot";
import { waitlistRegistrationEntries } from "#lib/schemas/beginnersWaitlist.js";
import { guardianRules } from "#lib/schemas/phone-fields.js";

const newPersonEntries = {
	id: v.pipe(v.string(), v.uuid("Unknown workshop.")),
	...waitlistRegistrationEntries,
};

/**
 * ALE-384: "Not on the Waitlist? Add them" — the public registration form,
 * sent through the staff path (works while registration is closed), then the
 * same Fast-track. The output body is the registration request.
 */
export const fastTrackNewPersonSchema = v.pipe(
	v.object(newPersonEntries),
	...guardianRules<
		v.InferOutput<v.ObjectSchema<typeof newPersonEntries, undefined>>
	>(),
	v.transform(({ id, ...body }) => ({
		id,
		body: body satisfies WaitlistEntryCreateRequest,
	})),
);

export type FastTrackNewPersonInput = v.InferInput<
	typeof fastTrackNewPersonSchema
>;
