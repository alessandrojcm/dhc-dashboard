import { error } from "@sveltejs/kit";
import { workshopsAttendees } from "@dhc/api-client";
import { apiClientOptions } from "#lib/server/api-client.js";
import { authorizationFor } from "#lib/server/authorization/index.js";
import type { RequestEvent } from "@sveltejs/kit";

/** The load of the attendance desk and the door: one read, one capability. */
export async function loadWorkshopAttendees(
	{ locals, cookies }: Pick<RequestEvent, "locals" | "cookies">,
	workshopId: string,
) {
	const { session } = await locals.safeGetSession();
	// GH-510: same `workshops.manage` rule the request hook applies to the
	// `/dashboard/workshops` subtree; the authoritative check is Phoenix's.
	authorizationFor(session).require("workshops.manage");

	// Single Phoenix read (`GET /api/workshops/{id}/attendees`) returning the
	// combined Workshop summary + attendees + refunds payload. Phoenix enforces
	// the `workshops.manage` capability via the `:workshops_manage` pipeline —
	// see ADR 0005. The historical beginners-coordinator registration
	// visibility drift is NOT reproduced (Phoenix 403s it). ALE-164: the `_dhc_session` cookie is forwarded by
	// `apiClientOptions(cookies)`; the Supabase JWT path is removed.
	const {
		data,
		error: apiError,
		response,
	} = await workshopsAttendees({
		...apiClientOptions(cookies),
		path: { id: workshopId },
	});

	if (apiError) {
		// Surface Phoenix's 404 (missing Workshop) and 403 (insufficient role)
		// to the user; fall back to 503 for auth/network/5xx failures.
		if (response?.status === 404) {
			error(404, "Workshop not found");
		}
		if (response?.status === 403) {
			error(403, "Insufficient role");
		}
		error(503, "Unable to load workshop attendees");
	}

	// `data` is the full `WorkshopAttendeesResponse` envelope
	// (`{ data: { workshop, attendees, refunds } }`). Returned verbatim as
	// `initialData` for the client-side TanStack Query so SSR and refetch share
	// one shape.
	return {
		attendeesResponse: data,
	};
}
