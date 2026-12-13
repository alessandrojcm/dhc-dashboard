/**
 * Tear model of the Invitation Acceptance payment step's browser machine
 * (GH-509). Drives the real `paymentMachine` with deferred Stripe work (the
 * Payment Element load and the confirmation token) and the server's answers
 * to a submission, and checks its moduledoc's promises: a payment is handed
 * to the server at most once per attempt, always with the token the latest
 * preparation produced, a terminal (`expired`) failure is final, retries go
 * back to the right state, and the failure copy is shown exactly when the
 * machine is in a failure state.
 *
 * Run: `npx tear test src/lib/invitation-acceptance/payment-machine.tear.ts`
 * from `apps/web` (needs Bun on PATH).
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
import type { PreparedPayment } from "./payment-machine.js";

const { paymentMachine, paymentMachineStates, paymentSubmitPresentation } =
	await import("./payment-machine.js");

type Act =
	| { op: "request" }
	| { op: "retry" }
	| { op: "serverFails"; recoverable: boolean }
	| { op: "load"; ok: boolean }
	| { op: "prepare"; ok: boolean };

type Deferred<T> = { resolve: (value: T) => void; reject: (e: Error) => void };

type Recorder = {
	complimentary: boolean;
	loads: Deferred<void>[];
	prepares: { id: number; deferred: Deferred<PreparedPayment> }[];
	loadCalls: number;
	prepareCalls: number;
	/** Token of the latest preparation that resolved. */
	latestToken: string | undefined;
	submits: (string | undefined)[];
	/** Failures the machine accepted while submitting. */
	answeredFailures: number;
	everExpired: boolean;
	violations: string[];
};
type App = Recorder & { actor: Actor<typeof paymentMachine> };

type Snap = {
	value: string;
	failure: boolean;
	disabled: boolean;
	submits: number;
	answeredFailures: number;
	loadCalls: number;
	pendingLoads: number;
	pendingPrepares: number;
	complimentary: boolean;
	everExpired: boolean;
	violations: string[];
};

const stateOf = (app: App) => String(app.actor.getSnapshot().value);

const payment = host<App, Act, null, Snap>({
	open: (ctx) => {
		const recorder: Recorder = {
			complimentary: BigInt(ctx.seed) % 4n === 0n,
			loads: [],
			prepares: [],
			loadCalls: 0,
			prepareCalls: 0,
			latestToken: undefined,
			submits: [],
			answeredFailures: 0,
			everExpired: false,
			violations: [],
		};
		const machine = paymentMachine.provide({
			actors: {
				loadPaymentElement: fromPromise<void, void>(
					() =>
						new Promise<void>((resolve, reject) => {
							recorder.loadCalls += 1;
							recorder.loads.push({ resolve, reject });
						}),
				),
				preparePayment: fromPromise<
					PreparedPayment,
					{ complimentary: boolean }
				>(({ input }) => {
					recorder.prepareCalls += 1;
					const id = recorder.prepareCalls;
					if (input.complimentary !== recorder.complimentary)
						recorder.violations.push("prepare-input");
					return new Promise<PreparedPayment>((resolve, reject) => {
						recorder.prepares.push({
							id,
							deferred: {
								resolve: (value) => {
									recorder.latestToken = value.confirmationToken;
									resolve(value);
								},
								reject,
							},
						});
					});
				}),
			},
			actions: {
				submitPayment: (_, params: PreparedPayment) => {
					recorder.submits.push(params.confirmationToken);
				},
			},
		});
		const actor = createActor(machine, {
			input: { complimentary: recorder.complimentary },
		});
		actor.start();
		return Object.assign(recorder, { actor });
	},
	act: async (app, a) => {
		const before = stateOf(app);
		switch (a.op) {
			case "request":
				app.actor.send({ type: "PAYMENT_REQUESTED" });
				break;
			case "retry":
				app.actor.send({ type: "RETRY_REQUESTED" });
				break;
			case "serverFails":
				app.actor.send({
					type: "SUBMISSION_FAILED",
					message: "Phoenix said no",
					recoverable: a.recoverable,
				});
				if (before === "submitting") app.answeredFailures += 1;
				break;
			case "load": {
				// Settle the oldest outstanding load, even one the machine left.
				const next = app.loads.shift();
				if (!next) break;
				if (a.ok) next.resolve();
				else next.reject(new Error("Stripe did not load"));
				break;
			}
			case "prepare": {
				const next = app.prepares.shift();
				if (!next) break;
				if (a.ok)
					next.deferred.resolve({
						confirmationToken: app.complimentary
							? undefined
							: `ctoken_${next.id}`,
					});
				else next.deferred.reject(new Error("Card declined by Stripe"));
				break;
			}
		}
		await new Promise((r) => setTimeout(r, 0));
		const after = stateOf(app);
		if (before === "expired" && after !== "expired")
			app.violations.push(`left-expired:${a.op}->${after}`);
		if (after === "expired") app.everExpired = true;
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor.getSnapshot();
		const value = String(snapshot.value);
		const state = paymentMachineStates.find((name) => name === value);
		const presentation = state ? paymentSubmitPresentation[state] : undefined;
		return {
			value,
			failure: snapshot.context.failure !== undefined,
			disabled: presentation?.disabled ?? false,
			submits: app.submits.length,
			answeredFailures: app.answeredFailures,
			loadCalls: app.loadCalls,
			pendingLoads: app.loads.length,
			pendingPrepares: app.prepares.length,
			complimentary: app.complimentary,
			everExpired: app.everExpired,
			violations: [
				...app.violations,
				...(app.submits.length > 0 && app.submits.at(-1) !== app.latestToken
					? [`stale-token:${app.submits.at(-1)}!=${app.latestToken}`]
					: []),
			],
		};
	},
	close: (app) => {
		app.actor.stop();
	},
});

export default test<Act, Record<string, never>, { payment: typeof payment }>({
	id: "invitation-payment-machine",
	maxSteps: 14,
	concurrency: 2,
	allowPending: true,
	hosts: { payment },
	state: () => ({}),
	choices(w): Choice<Act>[] {
		const s = w.snapshots.payment;
		const list: Choice<Act>[] = [
			choice<Act>({ op: "request" }, 3),
			choice<Act>({ op: "retry" }),
			choice<Act>({ op: "serverFails", recoverable: true }, 2),
			choice<Act>({ op: "serverFails", recoverable: false }),
		];
		if ((s?.pendingLoads ?? 0) > 0) {
			list.push(choice<Act>({ op: "load", ok: true }, 3));
			list.push(choice<Act>({ op: "load", ok: false }));
		}
		if ((s?.pendingPrepares ?? 0) > 0) {
			list.push(choice<Act>({ op: "prepare", ok: true }, 3));
			list.push(choice<Act>({ op: "prepare", ok: false }));
		}
		return list;
	},
	act(w, a) {
		w.hosts.payment.send(a);
	},
	check(w) {
		const s = w.snapshots.payment;
		expect(s.violations, "machine-violations").toEqual([]);
		// One submission per attempt: a new one only after Phoenix answered
		// the previous with a failure.
		assert(
			s.submits <= s.answeredFailures + 1,
			"one-submission-per-attempt",
			`${s.submits} submits, ${s.answeredFailures} answered failures`,
		);
		if (s.value === "submitting") {
			expect(s.submits, "submitting-has-one-in-flight").toEqual(
				s.answeredFailures + 1,
			);
		}
		if (s.complimentary) {
			expect(s.loadCalls, "complimentary-never-loads-stripe").toEqual(0);
		}
		if (s.everExpired) expect(s.value, "expired-is-final").toEqual("expired");
		const failureState =
			s.value === "failed" ||
			s.value === "expired" ||
			s.value === "unavailable";
		expect(s.failure, "failure-shown-iff-failure-state").toEqual(failureState);
		if (s.value === "preparing" || s.value === "submitting") {
			expect(s.disabled, "busy-disables-submit").toEqual(true);
		}
	},
});
