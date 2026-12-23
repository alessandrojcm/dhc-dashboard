import { loadWorkshopAttendees } from "#lib/server/api/workshop-attendees.js";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = (event) =>
	loadWorkshopAttendees(event, event.params.id);
