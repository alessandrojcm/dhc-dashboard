import { invalid } from "@sveltejs/kit";
import { form, getRequestEvent } from "$app/server";
import {
	workshopsCreate,
	workshopsShow,
	workshopsUpdate,
	type WorkshopManagementRequest,
	type WorkshopManagementUpdateRequest,
} from "@dhc/api-client";
import Dinero from "dinero.js";
import { authorize } from "#lib/server/auth.js";
import { apiErrorMessage } from "#lib/api-error.js";
import { commandResult } from "#lib/server/api/command-result.js";
import { apiClientOptions } from "#lib/server/api-client.js";
import {
	CreateWorkshopRemoteSchema,
	UpdateWorkshopRemoteSchema,
	movesOntoDublinToday,
	startsDublinToday,
} from "#lib/schemas/workshop.js";
import { attributeWorkshopRejection } from "./workshop-form-rejection.js";

const SCHEDULED_TODAY = "Workshop cannot be scheduled for today";

/** A euro amount from the form as whole cents. */
const cents = (euros: number) =>
	Dinero({ amount: Math.round(euros * 100), currency: "EUR" }).getAmount();

/**
 * Destination fields for the request body: an omitted field (`undefined`)
 * preserves the stored destination, an emptied field clears it (`null`), and
 * a value passes through. The edit form always submits the fields it
 * prefilled, so an unrelated edit resubmits the stored values.
 *
 * ALE-442: a selected Google Place ID is the only part of a selection ever
 * sent, and it sends no manual text beside it (a place or text, never both).
 */
function destinationPayload(data: {
	destination_text?: string;
	destination_place_id?: string;
}): Pick<
	WorkshopManagementUpdateRequest,
	"destinationText" | "destinationPlaceId"
> {
	const placeId = data.destination_place_id?.trim() || null;
	return {
		destinationText:
			data.destination_text === undefined
				? undefined
				: placeId
					? null
					: data.destination_text.trim() || null,
		destinationPlaceId:
			data.destination_place_id === undefined ? undefined : placeId,
	};
}

export const createWorkshop = form(
	CreateWorkshopRemoteSchema,
	async (data, issue) => {
		const event = getRequestEvent();
		await authorize(event.locals, "workshops.manage");

		const startDate = new Date(data.workshop_date);
		if (startsDublinToday(startDate)) {
			invalid(issue.workshop_date(SCHEDULED_TODAY));
		}

		const memberPriceCents = cents(data.price_member);
		// Phoenix needs both prices. Only a members-only workshop, which nobody
		// else can book, repeats the member price; the schema makes a public one
		// name its own.
		const nonMemberPriceCents = data.is_public
			? cents(data.price_non_member ?? 0)
			: memberPriceCents;

		const workshopData: WorkshopManagementRequest = {
			title: data.title,
			description: data.description || null,
			location: data.location,
			...destinationPayload(data),
			startDate: startDate.toISOString(),
			endDate: new Date(data.workshop_end_date).toISOString(),
			maxCapacity: data.max_capacity,
			priceMember: memberPriceCents,
			priceNonMember: nonMemberPriceCents,
			isPublic: data.is_public || false,
			refundDays: data.refund_deadline_days ?? 0,
			announceDiscord: data.announce_discord || false,
			announceEmail: data.announce_email || false,
		};

		const result = await commandResult(
			workshopsCreate({
				...apiClientOptions(event.cookies),
				body: workshopData,
			}),
			"Failed to create workshop. Please try again later.",
			attributeWorkshopRejection(issue, {
				isPublic: data.is_public ?? false,
			}),
		);

		if (!result.ok) {
			// Shown beside the submit button; the form keeps what was entered.
			invalid(result.error);
		}

		const workshop = result.data.workshop;

		return {
			success: `Workshop "${workshop.title}" created successfully!`,
			workshopId: workshop.id,
		};
	},
);

export const updateWorkshop = form(
	UpdateWorkshopRemoteSchema,
	async (data, issue) => {
		const event = getRequestEvent();
		await authorize(event.locals, "workshops.manage");
		const workshopId = event.params.id;

		if (!workshopId) {
			throw new Error("Workshop ID is required");
		}

		// The form submits the start on every save, so judge a start on Dublin's
		// today against the saved one: moving a workshop onto today is refused,
		// like scheduling it for today, but a workshop already taking place today
		// can still be edited. Only a start on today costs the extra read.
		if (data.workshop_date) {
			const now = new Date();
			const start = new Date(data.workshop_date);
			if (startsDublinToday(start, now)) {
				const current = await workshopsShow({
					...apiClientOptions(event.cookies),
					path: { workshopId },
				});
				if (current.error) {
					invalid(
						apiErrorMessage(
							current.error,
							"Failed to update workshop. Please try again later.",
						),
					);
				}
				const persisted = new Date(current.data.data.workshop.startDate);
				if (movesOntoDublinToday(start, persisted, now)) {
					invalid(issue.workshop_date(SCHEDULED_TODAY));
				}
			}
		}

		// Transform form data to database format
		const updateData: WorkshopManagementUpdateRequest = {
			title: data.title,
			description: data.description || null,
			location: data.location,
			// The edit form submits the destination fields it prefilled, so an
			// unrelated edit resubmits the stored values (preserving them) and an
			// emptied field is an explicit clear (null).
			...destinationPayload(data),
			// Pass the submitted instants through untouched: the form keeps both
			// fields coherent when only the date or only the time changes. Do NOT
			// rebuild endDate from startDate plus endDate's local time-of-day — that
			// silently drops a midnight rollover whenever the Workshop crosses days,
			// producing an end_date before start_date.
			startDate: data.workshop_date
				? new Date(data.workshop_date).toISOString()
				: undefined,
			endDate: data.workshop_end_date
				? new Date(data.workshop_end_date).toISOString()
				: undefined,
			maxCapacity: data.max_capacity,
			isPublic: data.is_public,
			refundDays: data.refund_deadline_days ?? undefined,
			announceDiscord: data.announce_discord,
			announceEmail: data.announce_email,
		};

		// Locked prices are not submitted, and a members-only workshop submits no
		// non-member price; both leave the stored value alone.
		if (data.price_member !== undefined) {
			updateData.priceMember = cents(data.price_member);
		}
		if (data.is_public && data.price_non_member !== undefined) {
			updateData.priceNonMember = cents(data.price_non_member);
		}

		const result = await commandResult(
			workshopsUpdate({
				...apiClientOptions(event.cookies),
				path: { workshopId },
				body: updateData,
			}),
			"Failed to update workshop. Please try again later.",
			attributeWorkshopRejection(issue, {
				isPublic: data.is_public ?? false,
			}),
		);

		if (!result.ok) {
			// Shown beside the submit button; the form keeps what was entered.
			invalid(result.error);
		}

		const workshop = result.data.workshop;

		return { success: `Workshop "${workshop.title}" updated successfully!` };
	},
);
