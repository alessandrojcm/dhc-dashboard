import type { ApiFieldMessages } from "#lib/api-error.js";
import type {
	CommandIssue,
	FieldAttribution,
} from "#lib/server/api/command-result.js";

/**
 * The workshop form control showing each public camelCase field Phoenix may
 * refuse, so the entered values survive the rejection beside the message
 * (ALE-440). A field missing here has no place for an error in the form.
 */
const FORM_FIELDS = {
	title: "title",
	description: "description",
	location: "location",
	destinationText: "destination_text",
	// ALE-442: a refused selection is shown on the destination input.
	destinationPlaceId: "destination_place_id",
	startDate: "workshop_date",
	endDate: "workshop_end_date",
	maxCapacity: "max_capacity",
	refundDays: "refund_deadline_days",
	isPublic: "is_public",
	priceMember: "price_member",
	priceNonMember: "price_non_member",
} as const;

type PublicField = keyof typeof FORM_FIELDS;
type FormField = (typeof FORM_FIELDS)[PublicField];

export type WorkshopIssueRoot = Record<
	FormField,
	(message: string) => CommandIssue
>;

const isPublicField = (field: string): field is PublicField =>
	Object.hasOwn(FORM_FIELDS, field);

/**
 * Turns a Phoenix rejection's fields into issues on the form's controls. The
 * non-member price is only on screen while the workshop is public; any field
 * without a visible control is reported as unattributed, which keeps the
 * problem's own sentence at form level.
 */
export function attributeWorkshopRejection(
	issue: WorkshopIssueRoot,
	{ isPublic }: { isPublic: boolean },
) {
	return (fields: ApiFieldMessages[]): FieldAttribution => {
		const issues: CommandIssue[] = [];
		let unattributed = false;

		for (const { field, messages } of fields) {
			if (!isPublicField(field) || (field === "priceNonMember" && !isPublic)) {
				unattributed = true;
				continue;
			}
			const build = issue[FORM_FIELDS[field]];
			issues.push(...messages.map((message) => build(message)));
		}

		return { issues, unattributed };
	};
}
