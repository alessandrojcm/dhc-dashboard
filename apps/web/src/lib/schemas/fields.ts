/**
 * Field validators shared by the person-details form schemas.
 *
 * Internal building block: forms import their own form schema (for example
 * `#lib/schemas/beginnersWaitlist.js`), never these validators directly. Every
 * validator takes the remote form's string input, so the schemas built from
 * them can be passed to `form(...)` and `.preflight(...)` unchanged.
 *
 * Dates of birth stay `YYYY-MM-DD` strings throughout: the age rules parse the
 * string with dayjs (a bare ISO date is local midnight), never via `new Date`.
 *
 * Phone validators live in `phone-fields.ts`: they carry libphonenumber's
 * metadata, which a form without a phone field must not download.
 */
import dayjs from "dayjs";
import * as v from "valibot";

/** Minimum age to train, for insurance reasons. */
export const MINIMUM_AGE = 16;
/** Applicants younger than this need a guardian. */
export const ADULT_AGE = 18;

/** Whole years between a `YYYY-MM-DD` date of birth and today. */
export const calculateAge = (dateOfBirth: string) =>
	dayjs().diff(dayjs(dateOfBirth), "year");

/** Whether a `YYYY-MM-DD` date of birth belongs to someone under 18. */
export const isMinor = (dateOfBirth: string) =>
	calculateAge(dateOfBirth) < ADULT_AGE;

/** Required text, such as a first or last name. */
export const requiredText = (message: string) =>
	v.pipe(v.string(), v.nonEmpty(message));

/** A required email address, lowercased. */
export const email = (message = "Please enter your email.") =>
	v.pipe(
		v.string(),
		v.nonEmpty(message),
		v.email("Email is invalid."),
		v.toLowerCase(),
	);

/** A well-formed civil date. */
export const isoDate = v.pipe(v.string(), v.isoDate());
/** Whether a `YYYY-MM-DD` date of birth is old enough to train. */
export const isOldEnough = (input: string) =>
	calculateAge(input) >= MINIMUM_AGE;

/** A required `YYYY-MM-DD` date of birth of someone at least 16 years old. */
export const dateOfBirth = () =>
	v.pipe(
		v.string(),
		v.isoDate("Date of birth is required."),
		v.check(
			// A malformed date already has its issue; don't add a second one.
			(input) => !v.is(isoDate, input) || isOldEnough(input),
			`You must be at least ${MINIMUM_AGE} years old.`,
		),
	);

/** Optional pronouns written between slashes; blank when not shared. */
export const pronouns = () =>
	v.optional(
		v.pipe(
			v.string(),
			v.check(
				(input) => input === "" || /^\/?[\w-]+(\/[\w-]+)*\/?$/.test(input),
				"Pronouns must be written between slashes (e.g., he/him/they), or left blank.",
			),
		),
		"",
	);

/** A required gender selection. */
export const gender = () => requiredText("Please select your gender.");

/**
 * A required civil `YYYY-MM-DD` date (a date picker's value). One check, so
 * a blank picker reports one issue.
 */
export const civilDate = (message: string) =>
	v.pipe(v.string(), v.isoDate(message));

/**
 * An optional civil `YYYY-MM-DD` date: a blank picker means "use Phoenix's
 * default", so it leaves the output without the key.
 */
export const optionalCivilDate = (message: string) =>
	v.pipe(
		v.optional(v.string(), ""),
		v.transform((input) => input || undefined),
		v.optional(v.pipe(v.string(), v.isoDate(message))),
	);

/** A required `HH:MM` wall-clock time (a `type="time"` input). */
export const wallTime = (message: string) =>
	v.pipe(v.string(), v.regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, message));

/** An optional `HH:MM` wall-clock time; blank leaves the output without it. */
export const optionalWallTime = (message: string) =>
	v.pipe(
		v.optional(v.string(), ""),
		v.transform((input) => input || undefined),
		v.optional(
			v.pipe(v.string(), v.regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, message)),
		),
	);

/**
 * A required whole number of at least `min` (a number input). One check, so
 * a bad value reports one issue (remote-form issue lists key on the message).
 */
export const wholeNumber = (message: string, min = 1) =>
	v.pipe(
		v.number(message),
		v.check((input) => Number.isInteger(input) && input >= min, message),
	);

/** A required euro amount up to €999.99, as whole cents. */
export const euroAmountInCents = (message: string) =>
	v.pipe(
		v.number(message),
		v.minValue(0.01, message),
		v.maxValue(999.99, "The fee can be at most €999.99."),
		v.transform((euros) => Math.round(euros * 100)),
	);

/**
 * ALE-379: an optional Member pick (a combobox's hidden input). Blank means
 * "nobody", which Phoenix receives as `null`.
 */
export const optionalPrincipalId = (message: string) =>
	v.pipe(
		v.optional(v.string(), ""),
		v.transform((input) => input || null),
		v.nullable(v.pipe(v.string(), v.uuid(message))),
	);

/** ALE-379: several Member picks (one hidden input each); none is `[]`. */
export const principalIds = (message: string) =>
	v.optional(v.array(v.pipe(v.string(), v.uuid(message))), []);

/**
 * The optional destination (ALE-440/ALE-441/ALE-442), shared by the regular
 * Workshop and Beginners' Workshop forms beside each domain's own required
 * short venue label. The keys are `destination-input.svelte`'s hidden control
 * names: the manual text exactly as typed, or the Place ID of a chosen Google
 * suggestion (never both; Google's text is never submitted). Phoenix owns the
 * provenance rules.
 *
 * The text limit is Phoenix's (`Dhc.Destinations`): at most 500 graphemes of
 * the trimmed text, which is what `destinationBody` sends.
 */
const DESTINATION_TEXT_MAX = 500;
const graphemeSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
const graphemeCount = (text: string) =>
	[...graphemeSegmenter.segment(text)].length;

export const destinationEntries = {
	destination_text: v.optional(
		v.pipe(
			v.string(),
			v.check(
				(text) => graphemeCount(text.trim()) <= DESTINATION_TEXT_MAX,
				`Destination must be ${DESTINATION_TEXT_MAX} characters or fewer`,
			),
		),
		"",
	),
	destination_place_id: v.optional(v.pipe(v.string(), v.maxLength(255)), ""),
};
