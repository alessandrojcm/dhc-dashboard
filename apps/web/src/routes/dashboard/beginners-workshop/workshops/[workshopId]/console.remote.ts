/**
 * ALE-380: Pause / Resume automatic Batches from the workshop console, and
 * (ALE-384) Fast-track. Thin adapters — authorize, one generated Phoenix
 * call, translate the problem. Coordinators never send a Batch: the system
 * sweep does. (ALE-394) Reschedule. (ALE-386) `runIntakeCommand` runs one
 * console Intake command — Decline, Defer and Confirm with Carried Fee
 * (ALE-388), Cancel with refund (ALE-387), Resend link, Rotate link — with
 * its optional note; the console offers only Phoenix's `availableCommands`.
 * (ALE-393) `correctAttendance` corrects a finalised Intake to Phoenix's
 * `attendanceCorrections` target. (ALE-395) `cancelWorkshop` cancels the
 * workshop with an optional reason. `reOffer` offers a place again to
 * someone who missed the payment deadline (a Re-offer). Withdraw, Refund credit and the
 * failed-refund follow-ups are the refund module's (ALE-421,
 * `#lib/components/beginners-workshops/refunds/refunds.remote.ts`).
 */
import { form } from "$app/server";
import {
	beginnersWorkshopBatchesPause,
	beginnersWorkshopBatchesResume,
	beginnersWorkshopFastTrackNewPerson,
	beginnersWorkshopFastTrackWaitlistPerson,
	beginnersWorkshopIntakesConfirm,
	beginnersWorkshopIntakesCorrectAttendance,
	beginnersWorkshopIntakesCancelWithRefund,
	beginnersWorkshopIntakesDecline,
	beginnersWorkshopIntakesDefer,
	beginnersWorkshopIntakesReOffer,
	beginnersWorkshopIntakesResendLink,
	beginnersWorkshopIntakesRotateLink,
	beginnersWorkshopsCancel,
	beginnersWorkshopsReschedule,
	beginnersWorkshopsUpdateDestination,
} from "@dhc/api-client";
import {
	batchesCommandSchema,
	cancelWorkshopSchema,
	correctAttendanceSchema,
	fastTrackWaitlistPersonSchema,
	intakeCommandSchema,
	reOfferSchema,
	rescheduleWorkshopSchema,
} from "#lib/schemas/beginnersWorkshop.js";
import { fastTrackNewPersonSchema } from "#lib/schemas/beginnersWorkshopNewPerson.js";
import { beginnersWorkshopCommand } from "#lib/server/beginners-workshops/command.js";
import {
	newPersonFormPath,
	rescheduleFormPath,
} from "#lib/server/beginners-workshops/form-paths.js";
import { beginnersWorkshopsManageOptions } from "#lib/server/beginners-workshops/options.js";

const noFormFields = () => undefined;

export const pauseBatches = form(batchesCommandSchema, async ({ id }) => {
	const options = await beginnersWorkshopsManageOptions();
	return beginnersWorkshopCommand(
		beginnersWorkshopBatchesPause({ ...options, path: { id } }),
		{ fallback: "Could not pause offer rounds", formPath: noFormFields },
	);
});

export const resumeBatches = form(batchesCommandSchema, async ({ id }) => {
	const options = await beginnersWorkshopsManageOptions();
	return beginnersWorkshopCommand(
		beginnersWorkshopBatchesResume({ ...options, path: { id } }),
		{ fallback: "Could not resume offer rounds", formPath: noFormFields },
	);
});

export const fastTrackWaitlistPerson = form(
	fastTrackWaitlistPersonSchema,
	async ({ id, body }) => {
		const options = await beginnersWorkshopsManageOptions();
		return beginnersWorkshopCommand(
			beginnersWorkshopFastTrackWaitlistPerson({
				...options,
				path: { id },
				body,
			}),
			{
				fallback: "Could not add this person to this workshop",
				formPath: noFormFields,
			},
		);
	},
);

export const fastTrackNewPerson = form(
	fastTrackNewPersonSchema,
	async ({ id, body }) => {
		const options = await beginnersWorkshopsManageOptions();
		return beginnersWorkshopCommand(
			beginnersWorkshopFastTrackNewPerson({ ...options, path: { id }, body }),
			{
				fallback: "Could not add this person to the waitlist and this workshop",
				formPath: newPersonFormPath,
			},
		);
	},
);

/**
 * ALE-394: move the workshop's date, start time or venue. ALE-441: a
 * submission that moves nothing changes only the destination, through
 * Phoenix's destination-only command, which emails nobody.
 */
export const rescheduleWorkshop = form(
	rescheduleWorkshopSchema,
	async (input) => {
		const options = await beginnersWorkshopsManageOptions();
		const path = { id: input.id };
		const result = await beginnersWorkshopCommand(
			input.operation === "destination"
				? beginnersWorkshopsUpdateDestination({
						...options,
						path,
						body: input.body,
					})
				: beginnersWorkshopsReschedule({ ...options, path, body: input.body }),
			{
				fallback:
					input.operation === "destination"
						? "Could not save the destination"
						: "Could not reschedule the workshop",
				formPath: rescheduleFormPath,
			},
		);
		// Which change was saved, so the dialog can word the outcome.
		return result.ok ? { ...result, operation: input.operation } : result;
	},
);

/** ALE-395: cancel the workshop (it stays visible, read-only). */
export const cancelWorkshop = form(
	cancelWorkshopSchema,
	async ({ id, body }) => {
		const options = await beginnersWorkshopsManageOptions();
		return beginnersWorkshopCommand(
			beginnersWorkshopsCancel({ ...options, path: { id }, body }),
			{
				fallback: "Could not cancel the workshop",
				formPath: (field) => (field === "reason" ? ["reason"] : undefined),
			},
		);
	},
);

export const runIntakeCommand = form(
	intakeCommandSchema,
	async ({ id, intakeId, command, body }) => {
		const options = await beginnersWorkshopsManageOptions();
		const request = { ...options, path: { id, intakeId }, body };
		const calls = {
			decline: beginnersWorkshopIntakesDecline,
			defer: beginnersWorkshopIntakesDefer,
			confirm: beginnersWorkshopIntakesConfirm,
			cancel_with_refund: beginnersWorkshopIntakesCancelWithRefund,
			resend_link: beginnersWorkshopIntakesResendLink,
			rotate_link: beginnersWorkshopIntakesRotateLink,
		} satisfies Record<typeof command, typeof beginnersWorkshopIntakesDecline>;
		const call = calls[command](request);
		const result = await beginnersWorkshopCommand(call, {
			fallback: "Could not run this command",
			formPath: (field) => (field === "note" ? ["note"] : undefined),
		});
		// Which button was pressed, so the console can word the outcome.
		return result.ok ? { ...result, command } : result;
	},
);

/** ALE-393: correct one Intake's attendance after finalisation. */
export const correctAttendance = form(
	correctAttendanceSchema,
	async ({ id, intakeId, body }) => {
		const options = await beginnersWorkshopsManageOptions();
		const result = await beginnersWorkshopCommand(
			beginnersWorkshopIntakesCorrectAttendance({
				...options,
				path: { id, intakeId },
				body,
			}),
			{
				fallback: "Could not correct attendance",
				formPath: (field) => (field === "note" ? ["note"] : undefined),
			},
		);
		// Which correction was pressed, so the console can word the outcome.
		return result.ok ? { ...result, to: body.to } : result;
	},
);

/**
 * A Re-offer: a new place offer, in this workshop, to the person whose place
 * lapsed or was returned at the payment deadline. Phoenix decides whether it
 * may run (`availableCommands`) and again under its locks.
 */
export const reOffer = form(reOfferSchema, async ({ id, intakeId, body }) => {
	const options = await beginnersWorkshopsManageOptions();
	return beginnersWorkshopCommand(
		beginnersWorkshopIntakesReOffer({
			...options,
			path: { id, intakeId },
			body,
		}),
		{
			fallback: "Could not offer the place again",
			formPath: (field) => (field === "note" ? ["note"] : undefined),
		},
	);
});
