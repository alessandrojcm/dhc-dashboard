/**
 * The phone number validators, and the guardian rules that need them. Like
 * `fields.ts`, an internal building block of the form schemas; it is a module
 * of its own because it carries libphonenumber's metadata.
 */
import * as Sentry from "@sentry/sveltekit";
import {
	formatIncompletePhoneNumber,
	parsePhoneNumber,
	ParseError,
} from "libphonenumber-js/min";
import * as v from "valibot";
import { isMinor, isoDate, isOldEnough } from "#lib/schemas/fields.js";

const isValidPhoneNumber = (input: string) => {
	try {
		return Boolean(parsePhoneNumber(input, "IE")?.isValid());
	} catch (error) {
		// Parser refusals are ordinary invalid input, including while typing.
		if (!(error instanceof ParseError)) Sentry.captureException(error);
		return false;
	}
};

/** A required phone number, validated for Ireland by default and formatted. */
export const phoneNumber = (message = "Phone number is required.") =>
	v.pipe(
		v.string(),
		v.nonEmpty(message),
		v.check(isValidPhoneNumber, "Invalid phone number"),
		v.transform((input) => formatIncompletePhoneNumber(input)),
	);

/**
 * Whether guardian details are owed: only for a valid date of birth of an
 * applicant old enough to join but under 18. Validation issues leave the
 * dataset typed, so the guardian checks must not rely on `dateOfBirth`
 * having passed its own pipe.
 */
const needsGuardian = (input: string) =>
	v.is(isoDate, input) && isOldEnough(input) && isMinor(input);

/**
 * Guardian inputs as the form submits them. They are only rendered for
 * minors, so each one may be absent; `guardianRules` decides whether they are
 * required.
 */
export const guardianEntries = {
	guardianFirstName: v.optional(v.string()),
	guardianLastName: v.optional(v.string()),
	guardianPhoneNumber: v.optional(v.string()),
};

type GuardianKey = keyof typeof guardianEntries;

/** The part of a form the guardian rules read, parsed before they branch. */
const guardianRulesInput = v.object({
	dateOfBirth: v.string(),
	...guardianEntries,
});

type GuardianInput = v.InferOutput<typeof guardianRulesInput>;

/** A form's output once the guardian rules ran: guardian fields only for minors. */
export type WithGuardian<TInput extends GuardianInput> = Omit<
	TInput,
	GuardianKey
> &
	Partial<Record<GuardianKey, string>>;

/** Each guardian field's rule for a minor; `undefined` when the value is fine. */
const guardianIssue = {
	guardianFirstName: (value) =>
		value ? undefined : "Guardian first name is required for under 18s.",
	guardianLastName: (value) =>
		value ? undefined : "Guardian last name is required for under 18s.",
	guardianPhoneNumber: (value) => {
		if (!value) return "Guardian phone number is required for under 18s.";
		return isValidPhoneNumber(value) ? undefined : "Invalid phone number";
	},
} satisfies Record<
	GuardianKey,
	(value: string | undefined) => string | undefined
>;

const guardianKeys = v.keyof(v.object(guardianEntries)).options;

/**
 * Pipe actions for an object schema that spreads `guardianEntries` beside a
 * `dateOfBirth`. A minor must name a guardian, with each issue reported at its
 * guardian field so the remote form shows it there, and gets the guardian
 * phone formatted; an adult has the guardian fields stripped from the output.
 *
 * The check runs even when other fields have issues (like `partialCheck`), so
 * guardian issues appear together with the rest of the form's.
 */
export const guardianRules = <TInput extends GuardianInput>() =>
	[
		v.rawCheck<TInput>(({ dataset, addIssue }) => {
			const parsed = v.safeParse(guardianRulesInput, dataset.value);
			if (!parsed.success || !needsGuardian(parsed.output.dateOfBirth)) {
				return;
			}
			const input = parsed.output;
			for (const key of guardianKeys) {
				const message = guardianIssue[key](input[key]);
				if (!message) continue;
				addIssue({
					message,
					path: [
						{ type: "object", origin: "value", input, key, value: input[key] },
					],
				});
			}
		}),
		v.transform<TInput, WithGuardian<TInput>>((input) => {
			const {
				guardianFirstName,
				guardianLastName,
				guardianPhoneNumber,
				...rest
			} = input;
			if (!isMinor(input.dateOfBirth)) return rest;
			return {
				...rest,
				guardianFirstName,
				guardianLastName,
				guardianPhoneNumber:
					guardianPhoneNumber &&
					formatIncompletePhoneNumber(guardianPhoneNumber),
			};
		}),
	] as const;
