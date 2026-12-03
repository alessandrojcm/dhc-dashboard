import type {
	BeginnersWorkshopConsole,
	BeginnersWorkshopNextBatch,
	BeginnersWorkshopRosterIntake,
} from "@dhc/api-client";
import { describe, expect, it } from "vitest";
import {
	carriedFeeLabel,
	cancelPreviewLines,
	consoleTimeline,
	emailLogLine,
	followUpLabel,
	historyLine,
	attendanceCorrectionDone,
	attendanceCorrectionLabel,
	holdLabel,
	invitationSummary,
	INTAKE_COMMANDS,
	intakeCommandDone,
	intakeCommandLabel,
	nextBatchHeadline,
	nextBatchSize,
	nowCard,
	refundLabel,
	isIntakeButtonCommand,
	matchesPersonSearch,
	rosterGroups,
	unconfirmedCarriedFeeText,
	standingLabel,
	unpaidAfterWindowText,
} from "#lib/beginners-workshops/console.js";

function next(
	overrides: Partial<BeginnersWorkshopNextBatch> = {},
): BeginnersWorkshopNextBatch {
	return {
		status: "scheduled",
		goesOutAt: "2026-10-28T10:00:00Z",
		number: 2,
		size: 2,
		capacity: 3,
		paid: 1,
		people: [
			{
				firstName: "Aoife",
				lastName: "Byrne",
				minor: false,
				queueDate: "2025-01-01T12:00:00Z",
				confirms: false,
			},
			{
				firstName: "Bea",
				lastName: "Kelly",
				minor: true,
				queueDate: "2025-02-01T12:00:00Z",
				confirms: false,
			},
		],
		...overrides,
	};
}

function view(
	overrides: Partial<BeginnersWorkshopConsole> = {},
): BeginnersWorkshopConsole {
	return {
		workshop: {
			id: "6d9e6110-fc8c-4dcf-b64f-db21b20d5140",
			status: "scheduled",
			venue: "St. Andrew's Hall",
			destinationText: null,
			destinationProvider: null,
			destinationPlaceId: null,
			date: "2026-11-14",
			startTime: "18:30",
			endTime: null,
			capacity: 3,
			feeCents: 4000,
			paymentCutoff: "2026-11-11T18:30:00Z",
			paymentCutoffDate: "2026-11-11",
			paymentCutoffTime: "18:30",
			contactFromDate: "2026-10-20",
			contactFromEditable: false,
			paymentWindowDays: 7,
			offerPronouns: [],
			stage: "window_open",
			seats: {
				capacity: 3,
				paid: 1,
				holds: 0,
				free: 2,
				attended: 0,
				noShow: 0,
			},
			alerts: [],
			staff: { coach: null, assistants: [] },
		},
		batches: [
			{
				number: 1,
				size: 3,
				sentAt: "2026-10-20T09:00:00Z",
				windowEndsAt: "2026-10-27T23:59:59.999999Z",
			},
		],
		pause: {
			paused: false,
			pausedAt: null,
			pausedBy: null,
			resumedAt: null,
			resumedBy: null,
		},
		nextBatch: next(),
		roster: { seated: [], asked: [], attended: [], noShow: [], out: [] },
		failedRefunds: [],
		unpaidAfterWindow: [],
		unconfirmedCarriedFees: [],
		attention: [],
		fastTrackOpen: true,
		fastTrackHoldersOnly: false,
		finalisation: null,
		cancelPreview: null,
		cancellation: null,
		...overrides,
	};
}

function rosterIntake(
	id: string,
	overrides: Partial<BeginnersWorkshopRosterIntake> = {},
): BeginnersWorkshopRosterIntake {
	return {
		id,
		state: "contacted",
		origin: "batch",
		batchNumber: 1,
		firstName: "Aoife",
		lastName: "Byrne",
		minor: false,
		queueDate: "2025-01-01T12:00:00Z",
		contactedAt: "2026-10-20T09:00:00Z",
		holdExpiresAt: null,
		checkedInAt: null,
		refund: null,
		standing: "waiting",
		medical: false,
		windowEndsAt: "2026-10-27T22:59:59.999999Z",
		linkGeneration: 1,
		emailLog: [],
		history: [],
		earlierIntakes: [],
		availableCommands: [],
		attendanceCorrections: [],
		paidVia: null,
		carriedFee: null,
		refundChoice: null,
		refundTimingDaysToGo: null,
		...overrides,
	};
}

describe("the Next Batch preview", () => {
	it("says when it goes out, or why not", () => {
		expect(nextBatchHeadline(next())).toBe(
			"Offer round 2 goes out Wed 28 Oct, 10:00",
		);
		expect(nextBatchHeadline(next({ status: "due" }))).toMatch(
			/within a few minutes/,
		);
		expect(nextBatchHeadline(next({ status: "due", people: [] }))).toBe(
			"Offer round 2 is due, but nobody is waiting",
		);
		expect(nextBatchHeadline(next({ status: "paused" }))).toMatch(
			/^Automatic offers are paused/,
		);
		expect(nextBatchHeadline(next({ status: "full" }))).toMatch(
			/when a place becomes available/,
		);
		expect(nextBatchHeadline(next({ status: "closed" }))).toMatch(
			/No more automatic offers/,
		);
	});

	it("explains its size as capacity − paid", () => {
		expect(nextBatchSize(next())).toBe(
			"2 people to contact (3 places, 1 already paid)",
		);
		expect(nextBatchSize(next({ people: [] }))).toBe(
			"2 people to contact (3 places, 1 already paid); only 0 waiting",
		);
	});
});

describe("consoleTimeline", () => {
	it("marks the open window now and the next Batch next", () => {
		const steps = consoleTimeline(view());
		expect(steps.map((step) => [step.label, step.state])).toEqual([
			["Scheduled", "done"],
			["Offer round 1 · 3 people emailed", "now"],
			["Offer round 2 · 2 people next", "next"],
			["Payment deadline · workshop information emailed", "next"],
			["Workshop · check-in from an hour before", "next"],
			["Confirm attendance", "next"],
			["Follow-up email", "next"],
		]);
		expect(steps[1]?.when).toBe("Tue 20 Oct, 10:00 → Tue 27 Oct, 23:59");
	});

	it("has no next Batch once payment has closed, and marks the cutoff done", () => {
		const base = view();
		const steps = consoleTimeline(
			view({
				workshop: { ...base.workshop, stage: "payment_closed" },
				nextBatch: next({ status: "closed", people: [] }),
			}),
		);
		expect(steps.map((step) => step.label)).not.toContain(
			"Offer round 2 · 0 people next",
		);
		expect(
			steps.find((step) => step.label.startsWith("Payment deadline"))?.state,
		).toBe("done");
	});

	it("strikes through what a cancelled workshop will never do", () => {
		const base = view();
		const steps = consoleTimeline(
			view({
				workshop: { ...base.workshop, status: "cancelled", stage: "cancelled" },
			}),
		);
		expect(steps.at(-1)).toEqual({ label: "Cancelled", state: "done" });
		expect(
			steps.filter((step) => step.state === "skipped").map((s) => s.label),
		).toEqual([
			"Payment deadline · workshop information emailed",
			"Workshop · check-in from an hour before",
			"Confirm attendance",
			"Follow-up email",
		]);
	});
});

describe("ALE-395 cancellation", () => {
	it("words the Cancel dialog's counts, holds only when there are some", () => {
		expect(
			cancelPreviewLines({ deferred: 2, returned: 1, released: 1 }),
		).toEqual([
			"2 paid people will receive credit for a later workshop and a cancellation email. You can refund the credit if they prefer.",
			"1 person offered a place will return to the waitlist with their original priority and receive a cancellation email.",
			"1 place reserved during checkout will be released. Any payment that completes afterwards is refunded automatically.",
			"The assigned coach and assistants will be notified.",
		]);
		expect(
			cancelPreviewLines({ deferred: 0, returned: 0, released: 0 }),
		).toHaveLength(3);
	});

	it("names who cancelled it in the Now card", () => {
		const base = view();
		expect(
			nowCard(
				view({
					workshop: {
						...base.workshop,
						status: "cancelled",
						stage: "cancelled",
					},
					cancellation: {
						at: "2026-10-22T12:00:00Z",
						by: null,
						reason: null,
					},
				}),
			),
		).toMatchObject({
			title: "Cancelled",
			body: expect.stringMatching(/^Cancelled Thu 22 Oct, 13:00\. /),
		});
	});
});

describe("nowCard", () => {
	it("pairs the stage with the Next Batch", () => {
		expect(nowCard(view())).toEqual({
			title: "Offer round 1: waiting for replies",
			body: "Replies close Tue 27 Oct, 23:59. 1 of 3 paid. Offer round 2 goes out Wed 28 Oct, 10:00.",
		});
	});

	it("counts who is in once door check-in is open (ALE-390)", () => {
		const base = view();
		const seated = (id: string, checkedInAt: string | null) => ({
			id,
			state: "paid" as const,
			origin: "batch" as const,
			batchNumber: 1,
			firstName: "Cian",
			lastName: "Doyle",
			minor: false,
			queueDate: "2024-12-01T12:00:00Z",
			contactedAt: "2026-10-20T09:00:00Z",
			holdExpiresAt: null,
			checkedInAt,
			refund: null,
			standing: "waiting" as const,
			medical: false,
			windowEndsAt: "2026-10-27T22:59:59.999999Z",
			linkGeneration: 1,
			emailLog: [],
			history: [],
			earlierIntakes: [],
			availableCommands: [],
			attendanceCorrections: [],
			paidVia: null,
			carriedFee: null,
			refundChoice: null,
			refundTimingDaysToGo: null,
		});
		const today = (stage: "today_before_check_in" | "check_in_open") =>
			view({
				workshop: { ...base.workshop, stage },
				roster: {
					seated: [seated("a", "2026-11-14T18:00:00Z"), seated("b", null)],
					asked: [],
					attended: [],
					noShow: [],
					out: [],
				},
			});

		expect(nowCard(today("today_before_check_in"))).toEqual({
			title: "Today — check-in opens an hour before",
			body: "1 of 3 paid. Door check-in opens an hour before the 18:30 start.",
		});
		expect(nowCard(today("check_in_open"))).toEqual({
			title: "Today — check-in open",
			body: "1 of 2 in. 1 of 3 paid.",
		});
	});
});

describe("nowCard after the Payment Cutoff (ALE-385)", () => {
	const intake = (holdExpiresAt: string | null) => ({
		id: crypto.randomUUID(),
		state: "contacted" as const,
		origin: "batch" as const,
		batchNumber: 1,
		queueDate: "2025-01-01T12:00:00Z",
		contactedAt: "2026-10-20T09:00:00Z",
		holdExpiresAt,
		checkedInAt: null,
		refund: null,
		standing: "waiting" as const,
		medical: false,
		windowEndsAt: "2026-10-27T22:59:59.999999Z",
		linkGeneration: 1,
		emailLog: [],
		history: [],
		earlierIntakes: [],
		availableCommands: [],
		attendanceCorrections: [],
		paidVia: null,
		carriedFee: null,
		refundChoice: null,
		refundTimingDaysToGo: null,
		firstName: "Aoife",
		lastName: "Byrne",
		minor: false,
	});

	it("says what the cutoff did", () => {
		const base = view();
		expect(
			nowCard(
				view({ workshop: { ...base.workshop, stage: "payment_closed" } }),
			),
		).toEqual({
			title: "Payment deadline passed",
			body: "1 of 3 paid. People who paid receive the workshop information. Unpaid people without workshop credit are removed from the waitlist, or returned to it if the workshop was full.",
		});
	});

	it("does not describe credit holders as awaiting removal after the payment deadline", () => {
		const base = view();
		const card = nowCard(
			view({
				workshop: { ...base.workshop, stage: "payment_closed" },
				roster: {
					...base.roster,
					asked: [{ ...intake(null), carriedFee: "held" }],
				},
			}),
		);
		expect(card.body).toContain(
			"1 with workshop credit can still confirm their place",
		);
		expect(card.body).not.toContain("awaiting an automatic update");
	});

	it("names who is still in checkout or not settled yet", () => {
		const base = view();
		const card = nowCard(
			view({
				workshop: { ...base.workshop, stage: "payment_closed" },
				roster: {
					seated: [],
					asked: [intake("2026-11-11T18:50:00Z"), intake(null)],
					attended: [],
					noShow: [],
					out: [],
				},
			}),
		);
		expect(card.body).toMatch(
			/1 still completing payment\. Their places stay reserved until checkout ends\. 1 awaiting an automatic update within a few minutes\.$/,
		);
	});
});

describe("holdLabel (ALE-381)", () => {
	const now = new Date("2026-10-22T11:00:00Z");

	it("names when a live Seat Hold runs out on the Dublin clock", () => {
		expect(holdLabel({ holdExpiresAt: "2026-10-22T11:30:00Z" }, now)).toBe(
			"Paying now · place reserved until 12:30",
		);
	});

	it("keeps a hold Stripe has not ended yet as ending, and is null without one", () => {
		expect(holdLabel({ holdExpiresAt: "2026-10-22T10:59:00Z" }, now)).toBe(
			"Paying now · checkout ending",
		);
		expect(holdLabel({ holdExpiresAt: null }, now)).toBeNull();
	});
});

describe("after Attendance Finalisation (ALE-391)", () => {
	const intake = (id: string, state: "attended" | "no_show") => ({
		id,
		state,
		origin: "batch" as const,
		batchNumber: 1,
		queueDate: "2025-01-01T12:00:00Z",
		contactedAt: "2026-10-20T09:00:00Z",
		holdExpiresAt: null,
		checkedInAt: state === "attended" ? "2026-11-14T18:10:00Z" : null,
		firstName: "Aoife",
		lastName: "Byrne",
		minor: false,
		refund: null,
		standing:
			state === "attended" ? ("attended" as const) : ("removed" as const),
		medical: false,
		windowEndsAt: "2026-10-27T22:59:59.999999Z",
		linkGeneration: 1,
		emailLog: [],
		history: [],
		earlierIntakes: [],
		availableCommands: [],
		attendanceCorrections: [],
		paidVia: null,
		carriedFee: null,
		refundChoice: null,
		refundTimingDaysToGo: null,
	});

	function finalised(by: string | null = "Aoife Coach") {
		const base = view();
		return view({
			workshop: {
				...base.workshop,
				status: "finalised",
				stage: "finalised",
				seats: { ...base.workshop.seats, attended: 2, noShow: 1 },
			},
			nextBatch: next({ status: "closed", people: [] }),
			roster: {
				seated: [],
				asked: [],
				attended: [intake("a", "attended"), intake("b", "attended")],
				noShow: [intake("c", "no_show")],
				out: [rosterIntake("d", { state: "returned" })],
			},
			finalisation: {
				at: "2026-11-14T20:05:00Z",
				by,
				followUpAt: "2026-11-15T10:00:00Z",
				invitations: { attended: 2, invited: 1, joined: 0 },
			},
		});
	}

	it("filters the roster as All / Attended / No-show / Out", () => {
		expect(
			rosterGroups(finalised()).map((group) => [
				group.title,
				group.intakes.length,
			]),
		).toEqual([
			["All", 4],
			["Attended", 2],
			["Did not attend", 1],
			["No longer attending", 1],
		]);
		expect(rosterGroups(finalised())[0]?.intakes.map(({ id }) => id)).toEqual([
			"a",
			"b",
			"c",
			"d",
		]);
	});

	it("says who finalised it and the outcome", () => {
		expect(nowCard(finalised())).toEqual({
			title: "Attendance confirmed",
			body: "Confirmed Sat 14 Nov, 20:05 by Aoife Coach. 2 attended · 1 did not attend. Attendees were sent the follow-up email. You can correct attendance or send membership invitations.",
		});
		expect(nowCard(finalised(null)).body).toMatch(
			/^Confirmed Sat 14 Nov, 20:05 automatically at the end of the day\. .*Attendees get a follow-up email at 10:00 the next morning\./,
		);
	});

	it("marks the follow-up done from 10:00 the next morning", () => {
		const step = (now: string) =>
			consoleTimeline(finalised(), new Date(now)).slice(-2);

		expect(step("2026-11-15T09:59:00Z")).toEqual([
			{
				label: "Confirm attendance",
				when: "Sat 14 Nov, 20:05 · Aoife Coach",
				state: "done",
			},
			{ label: "Follow-up email", when: "Sun 15 Nov, 10:00", state: "next" },
		]);
		expect(step("2026-11-15T10:00:00Z")[1]?.state).toBe("done");
	});
});

describe("rosterGroups", () => {
	it("partitions scheduled rows by confirmation and payment status", () => {
		const groups = rosterGroups(
			view({
				roster: {
					seated: [rosterIntake("confirmed", { state: "paid" })],
					asked: [
						rosterIntake("credit", { carriedFee: "held" }),
						rosterIntake("payment"),
						rosterIntake("payment-hold", {
							holdExpiresAt: "2026-11-11T18:50:00Z",
						}),
					],
					attended: [],
					noShow: [],
					out: [rosterIntake("out", { state: "returned" })],
				},
			}),
		);

		expect(groups.map(({ title, intakes }) => [title, intakes.length])).toEqual(
			[
				["All", 5],
				["Confirmed", 1],
				["Awaiting payment", 2],
				["Awaiting confirmation", 1],
				["No longer attending", 1],
			],
		);
		expect(groups.map(({ key }) => key)).toEqual([
			"all",
			"seated",
			"awaitingPayment",
			"awaitingConfirmation",
			"out",
		]);
		expect(groups[0]?.intakes.map(({ id }) => id)).toEqual([
			"confirmed",
			"credit",
			"payment",
			"payment-hold",
			"out",
		]);
		const partitions = groups.slice(1).flatMap((group) => group.intakes);
		expect(partitions.map(({ id }) => id).sort()).toEqual([
			"confirmed",
			"credit",
			"out",
			"payment",
			"payment-hold",
		]);
		expect(new Set(partitions.map(({ id }) => id))).toHaveLength(5);
	});

	it("keeps every filter visible with a zero count for a cancelled workshop", () => {
		const base = view();
		const groups = rosterGroups(
			view({
				workshop: { ...base.workshop, status: "cancelled", stage: "cancelled" },
			}),
		);

		expect(groups.map(({ title, intakes }) => [title, intakes.length])).toEqual(
			[
				["All", 0],
				["Confirmed", 0],
				["Awaiting payment", 0],
				["Awaiting confirmation", 0],
				["No longer attending", 0],
			],
		);
		expect(groups.map(({ key }) => key)).toEqual([
			"all",
			"seated",
			"awaitingPayment",
			"awaitingConfirmation",
			"out",
		]);
	});
});

describe("refundLabel (ALE-382)", () => {
	const refund = {
		status: "completed" as const,
		method: "stripe" as const,
		automatic: true,
		amountCents: 4000,
		currency: "eur",
	};

	it("names failed, automatic and manual refunds", () => {
		expect(refundLabel({ refund: { ...refund, status: "failed" } })).toEqual({
			text: "Refund failed",
			tone: "failed",
		});
		expect(refundLabel({ refund })?.text).toBe("Refunded automatically");
		expect(
			refundLabel({ refund: { ...refund, status: "pending" } })?.text,
		).toBe("Automatic refund in progress");
		expect(refundLabel({ refund: { ...refund, method: "manual" } })?.text).toBe(
			"Refunded manually",
		);
		expect(refundLabel({ refund: null })).toBeNull();
	});
});

describe("Invitation handoff (ALE-392)", () => {
	it("words the finalised console's handoff line", () => {
		expect(invitationSummary({ attended: 3, invited: 2, joined: 1 })).toBe(
			"3 attended · 2 invited · 1 joined",
		);
	});

	it("labels an attended person's standing, leaving the Invitable ones to the Invite button", () => {
		expect(standingLabel("attended")).toBeNull();
		expect(standingLabel("invited")).toBe("Membership invitation sent");
		expect(standingLabel("joined")).toBe("Joined the club");
		expect(standingLabel(null)).toBeNull();
	});

	it("says whether the Follow-up went out or when it goes", () => {
		expect(
			followUpLabel({ status: "scheduled", at: "2026-11-15T10:00:00Z" }),
		).toBe("Scheduled Sun 15 Nov, 10:00");
		expect(followUpLabel({ status: "sent", at: "2026-11-15T10:00:01Z" })).toBe(
			"Sent Sun 15 Nov, 10:00",
		);
	});
});

describe("ALE-386: console Intake commands, email log and history", () => {
	it("names every command and words a repeat that changed nothing", () => {
		expect(INTAKE_COMMANDS).toEqual([
			"decline",
			"defer",
			"confirm",
			"cancel_with_refund",
			"withdraw",
			"refund_carried_fee",
			"resend_link",
			"rotate_link",
			"correct_attendance",
			"re_offer",
		]);
		expect(INTAKE_COMMANDS.map(intakeCommandLabel)).toEqual([
			"Decline place",
			"Move to a later workshop",
			"Confirm using credit",
			"Cancel with refund",
			"Withdraw…",
			"Refund credit",
			"Resend link",
			"Replace link",
			"Correct attendance",
			"Offer place again",
		]);
		expect(intakeCommandDone("rotate_link", "done")).toBe(
			"New link emailed. The old link no longer works",
		);
		expect(intakeCommandDone("decline", "already_done")).toBe(
			"Already done — nothing changed",
		);
	});

	it("ALE-393: words attendance corrections and their history", () => {
		expect(attendanceCorrectionLabel("attended")).toBe("Mark attended");
		expect(attendanceCorrectionLabel("no_show")).toBe("Mark as did not attend");
		expect(attendanceCorrectionLabel("deferred")).toBe(
			"Move to a later workshop instead",
		);
		expect(attendanceCorrectionDone("no_show", "already_done")).toBe(
			"Already done — nothing changed",
		);
		expect(attendanceCorrectionDone("attended", "done")).toBe(
			"Corrected to attended",
		);
		expect(
			historyLine({
				command: "correct_attendance",
				actor: "Clare Coord",
				occurredAt: "2026-11-16T11:00:00Z",
				note: null,
				correction: "deferred",
				byEmailReply: false,
			}),
		).toBe(
			"Non-attendance changed to a later workshop · Clare Coord · Mon 16 Nov, 11:00",
		);
	});

	it("story 97: words door check-ins and their undos with who and when", () => {
		expect(
			historyLine({
				command: "check_in",
				actor: "Aoife Coach",
				occurredAt: "2026-11-14T18:45:00Z",
				note: null,
				correction: null,
				byEmailReply: false,
			}),
		).toBe("Checked in at the door · Aoife Coach · Sat 14 Nov, 18:45");
		expect(
			historyLine({
				command: "undo_check_in",
				actor: null,
				occurredAt: "2026-11-14T18:46:00Z",
				note: null,
				correction: null,
				byEmailReply: false,
			}),
		).toBe("Check-in undone · a former member · Sat 14 Nov, 18:46");
	});

	it("ALE-388: words Carried Fees, a person's own confirm and a holder who hasn't confirmed", () => {
		expect(carriedFeeLabel("held")).toBe("Workshop credit available");
		expect(carriedFeeLabel(null)).toBeNull();
		expect(
			historyLine({
				command: "confirm",
				actor: null,
				occurredAt: "2026-10-22T11:00:00Z",
				note: null,
				correction: null,
				byEmailReply: false,
			}),
		).toBe(
			"Place confirmed using workshop credit · by the person · Thu 22 Oct, 12:00",
		);
		expect(
			historyLine({
				command: "defer",
				actor: null,
				occurredAt: "2026-10-22T11:00:00Z",
				note: null,
				correction: null,
				byEmailReply: false,
			}),
		).toBe("Moved to a later workshop · a former member · Thu 22 Oct, 12:00");
		expect(
			unconfirmedCarriedFeeText({
				id: "0b0c3b2e-8a43-4a8d-9a39-5b9d8a2ab002",
				firstName: "Dara",
				lastName: "Nolan",
				batchNumber: 1,
				contactedAt: "2026-10-20T09:00:00Z",
			}),
		).toBe("Offered Tue 20 Oct, 10:00");
	});

	it("shows a queued email's time and a scheduled one's due time or the next sweep", () => {
		const now = new Date("2026-11-01T12:00:00Z");
		expect(
			emailLogLine(
				{
					emailType: "declined",
					label: "Declined",
					at: "2026-10-22T11:00:00Z",
					scheduled: false,
				},
				now,
			),
		).toEqual({
			label: "Declined",
			when: "Thu 22 Oct, 12:00",
			scheduled: false,
		});
		expect(
			emailLogLine(
				{
					emailType: "pre_workshop",
					label: "Pre-workshop info",
					at: "2026-11-11T18:30:00Z",
					scheduled: true,
				},
				now,
			),
		).toEqual({
			label: "Pre-workshop info (scheduled)",
			when: "Wed 11 Nov, 18:30",
			scheduled: true,
		});
		expect(
			emailLogLine(
				{
					emailType: "pre_workshop",
					label: "Pre-workshop info",
					at: "2026-10-30T18:30:00Z",
					scheduled: true,
				},
				now,
			).when,
		).toBe("within a few minutes");
	});

	it("words a history entry, and an actor who is gone", () => {
		expect(
			historyLine({
				command: "decline",
				actor: null,
				occurredAt: "2026-10-22T11:00:00Z",
				note: null,
				correction: null,
				byEmailReply: false,
			}),
		).toBe("Declined · a former member · Thu 22 Oct, 12:00");
	});

	it("ALE-411: words a Reply Action as done by email reply", () => {
		expect(
			historyLine({
				command: "decline",
				actor: null,
				occurredAt: "2026-10-22T11:00:00Z",
				note: null,
				correction: null,
				byEmailReply: true,
			}),
		).toBe("Declined · by email reply · Thu 22 Oct, 12:00");
	});

	it("words someone unpaid after a fast-track window", () => {
		expect(
			unpaidAfterWindowText({
				id: "0b0c3b2e-8a43-4a8d-9a39-5b9d8a2ab002",
				firstName: null,
				lastName: null,
				batchNumber: null,
				windowEndsAt: "2026-11-11T18:30:00Z",
			}),
		).toBe("Reply period ended Wed 11 Nov, 18:30");
	});
});

describe("ALE-387: the Intake detail's command buttons", () => {
	it("withdraw and refund credit open the refund module's dialogs; every other command is a button", () => {
		expect(isIntakeButtonCommand("withdraw")).toBe(false);
		expect(isIntakeButtonCommand("refund_carried_fee")).toBe(false);
		expect(isIntakeButtonCommand("cancel_with_refund")).toBe(true);
	});
});

describe("matchesPersonSearch", () => {
	const seán = { firstName: "Seán", lastName: "Ó Briain" };

	it("matches every typed word, ignoring case, accents and order", () => {
		expect(matchesPersonSearch(seán, "sean")).toBe(true);
		expect(matchesPersonSearch(seán, "BRIAIN sea")).toBe(true);
		expect(matchesPersonSearch(seán, "sean murphy")).toBe(false);
	});

	it("matches everyone on an empty search, and nobody without a name", () => {
		expect(matchesPersonSearch(seán, "   ")).toBe(true);
		expect(
			matchesPersonSearch({ firstName: null, lastName: null }, "sean"),
		).toBe(false);
	});
});
