/**
 * Tear model of the membership reactivation dialog's protocol (ALE-450).
 *
 * Drives the real `reactivationMachine` with seeded selections, confirms,
 * closes and portal requests, and overlapping answers to the injected
 * lookup / reactivate / billing-portal calls (deferred promises the test
 * settles). Checks the moduledoc's rules: a submission goes out at most once
 * per confirm and never twice at a time, it carries the operator's last
 * selection, nothing is charged when both subscriptions are already active,
 * a submission cannot be dismissed, every outcome is reported, reconciled
 * and closed exactly once, and nothing reaches the operator after closing.
 *
 * Run: `npx tear test src/lib/membership/reactivation-machine.tear.ts`
 * (needs Bun on PATH).
 */
import {
	assert,
	choice,
	expect,
	host,
	test,
	type Choice,
} from "@anomaly/tear/mbt";
import { createActor, fromPromise, type Actor } from "xstate";
import "../testing/bun-lib-imports.js";
import type {
	ReactivationOutcome,
	ReactivationPreview,
	ReactivationResult,
	ReactivationSelection,
} from "./reactivation-machine.js";

const { reactivationMachine, reactivationView } =
	await import("./reactivation-machine.js");

const MEMBER = "11111111-1111-1111-1111-111111111111";
const START = "2026-12-13";

const savedMethod = {
	id: "pm_saved",
	last4: "1234",
	bankCode: "37040044",
	country: "DE",
};

const LOOKUPS = {
	lapsed: {
		memberId: MEMBER,
		savedPaymentMethod: savedMethod,
		membershipCoverage: { monthly: "lapsed", annual: "lapsed" },
	},
	annualOnly: {
		memberId: MEMBER,
		savedPaymentMethod: savedMethod,
		membershipCoverage: { monthly: "lapsed", annual: "active" },
	},
	complete: {
		memberId: MEMBER,
		savedPaymentMethod: savedMethod,
		membershipCoverage: { monthly: "active", annual: "active" },
	},
	noMethod: {
		memberId: MEMBER,
		savedPaymentMethod: null,
		membershipCoverage: { monthly: "lapsed", annual: "lapsed" },
	},
} satisfies Record<string, ReactivationPreview>;
type LookupName = keyof typeof LOOKUPS | "error";

type SubmitAnswer =
	| ReactivationOutcome
	| "refused"
	| "noSavedMethod"
	| "throws";

const SELECTIONS: ReactivationSelection[] = [
	{ startDate: "2026-12-20", annualFeeMode: "prorated_now" },
	{ startDate: "2027-01-07", annualFeeMode: "deferred_next_year" },
	{ startDate: "", annualFeeMode: "prorated_now" },
];

type Kind = "lookup" | "submit" | "portal";
type Act =
	| { op: "select"; index: number }
	| { op: "confirm" }
	| { op: "close" }
	| { op: "portal" }
	| { op: "lookup"; answer: LookupName }
	| { op: "submit"; answer: SubmitAnswer }
	| { op: "portalAnswer"; ok: boolean };

type Pending =
	| { kind: "lookup"; settle: (answer: LookupName) => void }
	| { kind: "submit"; settle: (answer: SubmitAnswer) => void }
	| { kind: "portal"; settle: (ok: boolean) => void };

type Recorder = {
	pending: Pending[];
	/** The selection the operator last chose while the dialog accepted it. */
	chosen: ReactivationSelection;
	coverageComplete: boolean;
	submits: number;
	generic: number;
	wrongSelection: number;
	chargedComplete: number;
	emptyDateSubmit: number;
	reports: number;
	reconciles: number;
	closes: number;
	afterClose: number;
	closed: boolean;
	/** A close that ended an in-flight submission. */
	dismissed: number;
};
type App = Recorder & { actor: Actor<typeof reactivationMachine> };

type Snap = {
	value: unknown;
	phase: string;
	submitting: boolean;
	pending: Kind[];
	submits: number;
	generic: number;
	wrongSelection: number;
	chargedComplete: number;
	emptyDateSubmit: number;
	reports: number;
	reconciles: number;
	closes: number;
	afterClose: number;
	dismissed: number;
	done: boolean;
};

function problem(detail: string, code?: string) {
	return { errors: { detail, ...(code && { code }) } };
}

const dialog = host<App, Act, null, Snap>({
	open: () => {
		const rec: Recorder = {
			pending: [],
			chosen: { startDate: START, annualFeeMode: "prorated_now" },
			coverageComplete: false,
			submits: 0,
			generic: 0,
			wrongSelection: 0,
			chargedComplete: 0,
			emptyDateSubmit: 0,
			reports: 0,
			reconciles: 0,
			closes: 0,
			afterClose: 0,
			closed: false,
			dismissed: 0,
		};
		const after = () => {
			if (rec.closed) rec.afterClose += 1;
		};
		const machine = reactivationMachine.provide({
			actors: {
				lookUpMethod: fromPromise<ReactivationPreview, { memberId: string }>(
					() =>
						new Promise((resolve, reject) => {
							rec.pending.push({
								kind: "lookup",
								settle: (answer) => {
									if (answer === "error") reject(new Error("network"));
									else {
										const preview = LOOKUPS[answer];
										rec.coverageComplete =
											preview.membershipCoverage.monthly === "active" &&
											preview.membershipCoverage.annual === "active";
										resolve(preview);
									}
								},
							});
						}),
				),
				reactivate: fromPromise<
					ReactivationResult,
					{ memberId: string; selection: ReactivationSelection }
				>(({ input }) => {
					rec.submits += 1;
					if (rec.coverageComplete) rec.chargedComplete += 1;
					if (input.selection.startDate === "") rec.emptyDateSubmit += 1;
					if (JSON.stringify(input.selection) !== JSON.stringify(rec.chosen))
						rec.wrongSelection += 1;
					return new Promise((resolve, reject) => {
						rec.pending.push({
							kind: "submit",
							settle: (answer) => {
								if (answer === "refused") {
									rec.generic += 1;
									reject(problem("Card declined"));
								} else if (answer === "throws") {
									rec.generic += 1;
									reject(new Error("network"));
								} else if (answer === "noSavedMethod")
									reject(problem("No method", "no_saved_payment_method"));
								else
									resolve({
										memberId: MEMBER,
										paymentState: answer,
										monthlySubscriptionId: "sub_m",
										annualSubscriptionId: "sub_a",
									});
							},
						});
					});
				}),
				openBillingPortal: fromPromise<{ url: string }, { memberId: string }>(
					() =>
						new Promise((resolve, reject) => {
							rec.pending.push({
								kind: "portal",
								settle: (ok) =>
									ok
										? resolve({ url: "https://billing.example/x" })
										: reject(problem("Stripe down")),
							});
						}),
				),
			},
			actions: {
				report: () => {
					rec.reports += 1;
					after();
				},
				reconcile: () => {
					rec.reconciles += 1;
					after();
				},
				showPortal: after,
				portalFailed: after,
				close: () => {
					rec.closes += 1;
				},
			},
		});
		const actor = createActor(machine, {
			input: { memberId: MEMBER, startDate: START },
		});
		actor.start();
		return Object.assign(rec, { actor });
	},
	act: async (app, a) => {
		const take = (kind: Kind) => {
			const index = app.pending.findIndex((p) => p.kind === kind);
			if (index === -1) return undefined;
			const [found] = app.pending.splice(index, 1);
			return found;
		};
		switch (a.op) {
			case "select": {
				const selection = SELECTIONS[a.index];
				const snapshot = app.actor.getSnapshot();
				if (snapshot.matches({ ready: "selecting" })) app.chosen = selection;
				app.actor.send({ type: "SELECT", ...selection });
				break;
			}
			case "confirm":
				app.actor.send({ type: "CONFIRM" });
				break;
			case "close": {
				const before = app.actor.getSnapshot();
				if (!before.hasTag("submitting")) app.closed = true;
				app.actor.send({ type: "CLOSE" });
				if (
					before.hasTag("submitting") &&
					!app.actor.getSnapshot().hasTag("submitting")
				)
					app.dismissed += 1;
				break;
			}
			case "portal":
				app.actor.send({ type: "OPEN_PORTAL" });
				break;
			case "lookup": {
				const next = take("lookup");
				if (next?.kind === "lookup") next.settle(a.answer);
				break;
			}
			case "submit": {
				const next = take("submit");
				if (next?.kind === "submit") next.settle(a.answer);
				break;
			}
			case "portalAnswer": {
				const next = take("portal");
				if (next?.kind === "portal") next.settle(a.ok);
				break;
			}
		}
		await new Promise((r) => setTimeout(r, 0));
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor.getSnapshot();
		const view = reactivationView(snapshot);
		return {
			value: snapshot.value,
			phase: view.phase,
			submitting: view.phase === "ready" && view.submitting,
			pending: app.pending.map((p) => p.kind),
			submits: app.submits,
			generic: app.generic,
			wrongSelection: app.wrongSelection,
			chargedComplete: app.chargedComplete,
			emptyDateSubmit: app.emptyDateSubmit,
			reports: app.reports,
			reconciles: app.reconciles,
			closes: app.closes,
			afterClose: app.afterClose,
			dismissed: app.dismissed,
			done: snapshot.status === "done",
		};
	},
	close: (app) => {
		app.actor.stop();
	},
});

type State = { confirms: number };

export default test<Act, State, { dialog: typeof dialog }>({
	id: "membership-reactivation",
	maxSteps: 12,
	concurrency: 2,
	allowPending: true,
	hosts: { dialog },
	state: () => ({ confirms: 0 }),
	choices(w): Choice<Act>[] {
		const pending = w.snapshots.dialog?.pending ?? [];
		const list: Choice<Act>[] = [
			choice<Act>({ op: "select", index: 0 }),
			choice<Act>({ op: "select", index: 1 }),
			choice<Act>({ op: "select", index: 2 }, 1),
			choice<Act>({ op: "confirm" }, 3),
			choice<Act>({ op: "close" }, 1),
			choice<Act>({ op: "portal" }, 1),
		];
		if (pending.includes("lookup")) {
			for (const answer of [
				"lapsed",
				"annualOnly",
				"complete",
				"noMethod",
				"error",
			] as const)
				list.push(choice<Act>({ op: "lookup", answer }, 2));
		}
		if (pending.includes("submit")) {
			for (const answer of [
				"succeeded",
				"terminal",
				"pending",
				"needs_action",
				"refused",
				"throws",
				"noSavedMethod",
			] as const)
				list.push(choice<Act>({ op: "submit", answer }, 2));
		}
		if (pending.includes("portal")) {
			list.push(choice<Act>({ op: "portalAnswer", ok: true }, 2));
			list.push(choice<Act>({ op: "portalAnswer", ok: false }, 2));
		}
		return list;
	},
	act(w, a) {
		if (a.op === "confirm") w.state.confirms += 1;
		w.hosts.dialog.send(a);
	},
	check(w) {
		const s = w.snapshots.dialog;
		assert(
			s.pending.filter((k) => k === "submit").length <= 1,
			"one-submission-at-a-time",
			JSON.stringify(s.pending),
		);
		assert(
			s.submits <= 1 + s.generic,
			"submits-once-per-attempt",
			`${s.submits} submissions after ${s.generic} refusals`,
		);
		assert(
			s.submits <= w.state.confirms,
			"submits-only-on-confirm",
			String(s.submits),
		);
		expect(s.wrongSelection, "submits-the-chosen-selection").toEqual(0);
		expect(s.chargedComplete, "never-charges-complete-coverage").toEqual(0);
		expect(s.emptyDateSubmit, "never-submits-without-a-date").toEqual(0);
		expect(s.afterClose, "nothing-after-close").toEqual(0);
		assert(s.reports <= 1, "reports-once", String(s.reports));
		expect(s.reconciles, "every-report-reconciles").toEqual(s.reports);
		assert(s.closes <= 1, "closes-once", String(s.closes));
		expect(s.dismissed, "submission-not-dismissed").toEqual(0);
		if (s.done) expect(s.closes, "done-closes").toEqual(1);
		if (s.reports === 1)
			expect(s.phase, "outcome-finishes").toEqual("finished");
	},
});
