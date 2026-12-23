import {
	workshopsAttendeesOptions,
	workshopsAttendeesQueryKey,
	workshopsUpdateAttendanceMutation,
	type WorkshopAttendeesResponse,
} from "@dhc/api-client";
import {
	createMutation,
	createQuery,
	useQueryClient,
} from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";

/**
 * The one Phoenix read behind the attendance desk and the door
 * (`GET /api/workshops/{id}/attendees`), seeded with the route load's
 * response. Phoenix enforces `workshops.manage` on it.
 */
export function createWorkshopAttendance(
	initial: () => WorkshopAttendeesResponse,
) {
	const queryClient = useQueryClient();
	const workshopId = $derived(initial().data.workshop.id);
	const query = createQuery(() => ({
		...workshopsAttendeesOptions({ path: { id: workshopId } }),
		initialData: initial(),
		// The server just read this; check-ins and refunds invalidate it at once.
		staleTime: 30_000,
	}));

	return {
		query,
		get workshopId() {
			return workshopId;
		},
		get workshop() {
			return query.data?.data.workshop;
		},
		get attendees() {
			return query.data?.data.attendees ?? [];
		},
		get refunds() {
			return query.data?.data.refunds ?? [];
		},
		/** Settles once the fresh list is shown. */
		refresh: () =>
			queryClient.invalidateQueries({
				queryKey: workshopsAttendeesQueryKey({ path: { id: workshopId } }),
			}),
	};
}

/** Marks registrations as attended; a refusal is shown as a toast. */
export function createCheckIn(
	workshopId: () => string,
	onSuccess: () => void | Promise<void>,
) {
	const mutation = createMutation(() => ({
		...workshopsUpdateAttendanceMutation(),
		onSuccess,
		onError: (error) => {
			toast.error(error.errors?.detail ?? "Failed to update attendance");
		},
	}));

	return {
		get isPending() {
			return mutation.isPending;
		},
		/** Settles once the command and `onSuccess` have finished, either way. */
		checkIn: async (registrationIds: string[]): Promise<void> => {
			if (registrationIds.length === 0) return;
			try {
				await mutation.mutateAsync({
					path: { workshopId: workshopId() },
					body: {
						updates: registrationIds.map((registrationId) => ({
							registrationId,
							attendanceStatus: "attended" as const,
							notes: "",
						})),
					},
				});
			} catch {
				// `onError` has already told the coordinator.
			}
		},
	};
}
