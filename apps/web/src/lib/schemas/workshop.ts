import * as v from "valibot";
import { dublinToday } from "#lib/club-calendar.js";
import { destinationEntries as destinationDetails } from "#lib/schemas/fields.js";

/**
 * Whether a workshop starting at `start` would start on Dublin's today, as
 * read at `now`. Both sides are Dublin days, so the check holds between
 * midnight and 01:00 in Irish Summer Time, when the UTC date is still
 * yesterday's.
 */
export function startsDublinToday(start: Date, now: Date = new Date()) {
	return dublinToday(start) === dublinToday(now);
}

/**
 * Whether an edit that moves a workshop's start from `persisted` to `start`
 * puts it on Dublin's today, as read at `now`. A workshop already taking
 * place today may keep its day (and move its time within it): the edit form
 * submits the start on every save, so only a move onto today is refused.
 */
export function movesOntoDublinToday(
	start: Date,
	persisted: Date,
	now: Date = new Date(),
) {
	return startsDublinToday(start, now) && !startsDublinToday(persisted, now);
}

/**
 * A draft workshop, as the AI generator produces it. A draft may still lack a
 * usable price (a "free" prompt gives 0): it only prefills the form, and the
 * form's own schema below asks for the price before anything is saved.
 */
export const BaseWorkshopSchema = v.object({
	title: v.pipe(
		v.string(),
		v.minLength(1, "Title is required"),
		v.maxLength(255),
	),
	description: v.optional(v.string(), ""),
	location: v.pipe(v.string(), v.minLength(1, "Location is required")),
	destination_text: destinationDetails.destination_text,
	destination_place_id: destinationDetails.destination_place_id,
	workshop_date: v.pipe(
		v.date(),
		v.check(
			(date) => !startsDublinToday(date),
			"Workshop cannot be scheduled for today",
		),
	),
	workshop_end_date: v.date(),
	max_capacity: v.pipe(
		v.number(),
		v.minValue(1, "Capacity must be at least 1"),
	),
	price_member: v.pipe(v.number(), v.minValue(0, "Price cannot be negative")),
	price_non_member: v.optional(
		v.pipe(v.number(), v.minValue(0, "Price cannot be negative")),
	),
	is_public: v.optional(v.boolean(), false),
	refund_deadline_days: v.nullable(
		v.pipe(v.number(), v.minValue(0, "Refund deadline cannot be negative")),
	),
	announce_discord: v.optional(v.boolean(), false),
	announce_email: v.optional(v.boolean(), false),
});

export const CreateWorkshopSchema = v.pipe(
	BaseWorkshopSchema,
	v.forward(
		v.partialCheck(
			[["workshop_date"], ["workshop_end_date"]],
			({ workshop_date, workshop_end_date }) =>
				workshop_end_date.getTime() > workshop_date.getTime(),
			"End time cannot be before start time",
		),
		["workshop_end_date"],
	),
);

export type CreateWorkshopInput = v.InferOutput<typeof CreateWorkshopSchema>;

/**
 * Coerces string "true"/"false" to boolean for hidden input fields.
 * Hidden inputs send string values, so we need to transform them.
 */
const booleanFromString = v.pipe(
	v.union([v.boolean(), v.literal("true"), v.literal("false"), v.undefined()]),
	v.transform((val) => val === true || val === "true"),
);

/** A required euro price. There is no free registration, so 0 is refused. */
const price = (message: string) =>
	v.pipe(v.number(message), v.minValue(0.01, message));

const MEMBER_PRICE_REQUIRED = "Enter a member price above €0";
const NON_MEMBER_PRICE_REQUIRED = "Enter a non-member price above €0";

/** The form's controls. Dates are ISO instants, which serialize as strings. */
const workshopFormEntries = v.object({
	title: v.pipe(
		v.string(),
		v.minLength(1, "Title is required"),
		v.maxLength(255),
	),
	description: v.optional(v.string(), ""),
	location: v.pipe(v.string(), v.minLength(1, "Location is required")),
	destination_text: destinationDetails.destination_text,
	destination_place_id: destinationDetails.destination_place_id,
	workshop_date: v.pipe(v.string(), v.nonEmpty("Workshop date is required")),
	workshop_end_date: v.pipe(
		v.string(),
		v.nonEmpty("Workshop end date is required"),
	),
	max_capacity: v.pipe(
		v.number(),
		v.minValue(1, "Capacity must be at least 1"),
	),
	price_member: price(MEMBER_PRICE_REQUIRED),
	// Only submitted (and only required) while the workshop is public.
	price_non_member: v.optional(price(NON_MEMBER_PRICE_REQUIRED)),
	is_public: v.optional(booleanFromString, false),
	refund_deadline_days: v.optional(
		v.pipe(v.number(), v.minValue(0, "Refund deadline cannot be negative")),
	),
	announce_discord: v.optional(booleanFromString, false),
	announce_email: v.optional(booleanFromString, false),
});

type WorkshopFormValues = Partial<v.InferOutput<typeof workshopFormEntries>>;

/**
 * The rules that read more than one control. They also run while other
 * controls have issues, so the form reports everything at once.
 *
 * Prices are judged only when they were submitted: locked pricing is a
 * disabled control, which submits nothing, so a stored price of 0 does not
 * stop the rest of the workshop being edited. An emptied price control does
 * submit its key, with no value.
 */
const workshopFormRules = <TInput extends WorkshopFormValues>() =>
	v.rawCheck<TInput>(({ dataset, addIssue }) => {
		// SAFETY: every caller pipes this after an object schema, whose dataset
		// is always an object; its values may still be invalid.
		const input = dataset.value as TInput;
		const report = (key: keyof WorkshopFormValues, message: string) =>
			addIssue({
				message,
				path: [
					{ type: "object", origin: "value", input, key, value: input[key] },
				],
			});

		const start = Date.parse(input.workshop_date ?? "");
		const end = Date.parse(input.workshop_end_date ?? "");
		if (end <= start) {
			report("workshop_end_date", "End time must be after the start time");
		}

		if (!("price_member" in input)) return;
		if (input.price_member === undefined && !hasIssue(dataset, "price_member"))
			report("price_member", MEMBER_PRICE_REQUIRED);
		if (input.is_public && input.price_non_member === undefined)
			report("price_non_member", NON_MEMBER_PRICE_REQUIRED);
	});

function hasIssue(
	dataset: { issues?: readonly v.BaseIssue<unknown>[] },
	key: keyof WorkshopFormValues,
) {
	return dataset.issues?.some((issue) => issue.path?.[0]?.key === key) ?? false;
}

/** The create form's schema. */
export const CreateWorkshopRemoteSchema = v.pipe(
	workshopFormEntries,
	workshopFormRules(),
);

/** The edit form's schema: a control that is not submitted is left alone. */
export const UpdateWorkshopRemoteSchema = v.pipe(
	v.partial(workshopFormEntries),
	workshopFormRules(),
);

export type CreateWorkshopRemoteInput = v.InferInput<
	typeof CreateWorkshopRemoteSchema
>;
export type UpdateWorkshopRemoteInput = v.InferInput<
	typeof UpdateWorkshopRemoteSchema
>;
