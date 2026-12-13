/**
 * Tear model of workshop express checkout (GH-512).
 *
 * Drives the real `workshopCheckoutMachine` with every injected actor as a
 * deferred promise the test settles, in overlapping rounds of
 * CONFIRM / RETRY / CANCEL / answers / unmounts, and checks the protocol the
 * moduledoc and unit tests promise: stage-aware retry (a completion failure
 * never creates a new PaymentIntent or confirms again), completion always
 * names the PaymentIntent the machine created, nothing runs after cancel or
 * stop, success and cancel notify at most once and never both, and a live
 * checkout always has something to press.
 *
 * Run: `npx tear test src/lib/components/workshops/workshop-checkout-machine.tear.ts --runs 300`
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
import {
	workshopCheckoutMachine,
	workshopCheckoutPresentation,
	type PaymentIntentCreated,
	type WorkshopCheckoutState,
} from "./workshop-checkout-machine.js";

type Kind = "load" | "create" | "prepare" | "confirm" | "complete";

type Pending = {
	kind: Kind;
	resolve: (value: PaymentIntentCreated | undefined) => void;
	reject: (error: Error) => void;
};

type Act =
	| { op: "confirm" }
	| { op: "retry" }
	| { op: "cancel" }
	| { op: "stop" }
	| { op: "answer"; ok: boolean };

type Recorder = {
	pending: Pending[];
	calls: Record<Kind, number>;
	failures: Record<Kind, number>;
	/** PaymentIntents created, in order. */
	intents: string[];
	/** Each prepare's client secret and each completion's PaymentIntent. */
	preparedWith: string[];
	completedWith: string[];
	confirmsSucceeded: number;
	success: number;
	cancel: number;
	stopped: boolean;
	callsAfterEnd: number;
	/** A payment was confirmed with Stripe and the checkout was then cancelled. */
	cancelledAfterPaid: boolean;
};
type App = Recorder & { actor: Actor<typeof workshopCheckoutMachine> };

type Snap = {
	state: WorkshopCheckoutState;
	stopped: boolean;
	pending: number;
	calls: Record<Kind, number>;
	failures: Record<Kind, number>;
	intents: string[];
	preparedWith: string[];
	completedWith: string[];
	confirmsSucceeded: number;
	success: number;
	cancel: number;
	callsAfterEnd: number;
	cancelledAfterPaid: boolean;
};

const zero = () =>
	({
		load: 0,
		create: 0,
		prepare: 0,
		confirm: 0,
		complete: 0,
	}) satisfies Record<Kind, number>;

const checkout = host<App, Act, null, Snap>({
	open: () => {
		const r: Recorder = {
			pending: [],
			calls: zero(),
			failures: zero(),
			intents: [],
			preparedWith: [],
			completedWith: [],
			confirmsSucceeded: 0,
			success: 0,
			cancel: 0,
			stopped: false,
			callsAfterEnd: 0,
			cancelledAfterPaid: false,
		};
		const call = (kind: Kind) =>
			new Promise<PaymentIntentCreated | undefined>((resolve, reject) => {
				r.calls[kind] += 1;
				if (r.stopped || r.success + r.cancel > 0) r.callsAfterEnd += 1;
				r.pending.push({
					kind,
					resolve,
					reject: (error) => {
						r.failures[kind] += 1;
						reject(error);
					},
				});
			});
		const machine = workshopCheckoutMachine.provide({
			actors: {
				loadStripe: fromPromise(async () => {
					await call("load");
				}),
				createPaymentIntent: fromPromise(async () => {
					const created = await call("create");
					if (!created) throw new Error("no intent");
					return created;
				}),
				preparePaymentElement: fromPromise(async ({ input }) => {
					r.preparedWith.push(input.clientSecret);
					await call("prepare");
				}),
				confirmPayment: fromPromise(async () => {
					await call("confirm");
					r.confirmsSucceeded += 1;
				}),
				completeRegistration: fromPromise(async ({ input }) => {
					r.completedWith.push(input.paymentIntentId);
					await call("complete");
				}),
			},
			actions: {
				notifySuccess: () => {
					r.success += 1;
				},
				notifyCancel: () => {
					r.cancel += 1;
					if (r.confirmsSucceeded > 0) r.cancelledAfterPaid = true;
				},
			},
		});
		const actor = createActor(machine, {
			input: { workshopId: "ws-1", customerId: "cus_1" },
		});
		actor.start();
		return Object.assign(r, { actor });
	},
	act: async (app, a) => {
		switch (a.op) {
			case "confirm":
				app.actor.send({ type: "CONFIRM" });
				break;
			case "retry":
				app.actor.send({ type: "RETRY" });
				break;
			case "cancel":
				app.actor.send({ type: "CANCEL" });
				break;
			case "stop":
				app.stopped = true;
				app.actor.stop();
				break;
			case "answer": {
				// Oldest first, so answers to calls a cancel or retry abandoned
				// arrive late, as a slow network would deliver them.
				const next = app.pending.shift();
				if (!next) break;
				if (!a.ok) {
					next.reject(new Error(`${next.kind} failed`));
				} else if (next.kind === "create") {
					const id = `pi_${app.intents.length + 1}`;
					app.intents.push(id);
					next.resolve({ clientSecret: `${id}_secret`, paymentIntentId: id });
				} else {
					next.resolve(undefined);
				}
				break;
			}
		}
		await new Promise((done) => setTimeout(done, 0));
		return null;
	},
	observe: (app) => ({
		// SAFETY: the machine is flat, so its value is always one state name.
		state: app.actor.getSnapshot().value as WorkshopCheckoutState,
		stopped: app.stopped,
		pending: app.pending.length,
		calls: { ...app.calls },
		failures: { ...app.failures },
		intents: [...app.intents],
		preparedWith: [...app.preparedWith],
		completedWith: [...app.completedWith],
		confirmsSucceeded: app.confirmsSucceeded,
		success: app.success,
		cancel: app.cancel,
		callsAfterEnd: app.callsAfterEnd,
		cancelledAfterPaid: app.cancelledAfterPaid,
	}),
	close: (app) => {
		app.actor.stop();
	},
});

type State = { confirms: number };

export default test<Act, State, { checkout: typeof checkout }>({
	id: "workshop-express-checkout",
	maxSteps: 14,
	concurrency: 2,
	allowPending: true,
	hosts: { checkout },
	state: () => ({ confirms: 0 }),
	choices(w): Choice<Act>[] {
		const s = w.snapshots.checkout;
		const list: Choice<Act>[] = [
			choice<Act>({ op: "confirm" }, 2),
			choice<Act>({ op: "retry" }, 2),
			choice<Act>({ op: "cancel" }),
			choice<Act>({ op: "stop" }),
		];
		if ((s?.pending ?? 0) > 0) {
			list.push(choice<Act>({ op: "answer", ok: true }, 4));
			list.push(choice<Act>({ op: "answer", ok: false }, 2));
		}
		return list;
	},
	act(w, a) {
		if (a.op === "confirm") w.state.confirms += 1;
		w.hosts.checkout.send(a);
	},
	check(w) {
		const s = w.snapshots.checkout;
		assert(
			s.success + s.cancel <= 1,
			"notify-at-most-once",
			`success ${s.success}, cancel ${s.cancel}`,
		);
		expect(s.callsAfterEnd, "no-call-after-cancel-or-stop").toEqual(0);
		// Stage-aware retry: each stage runs again only after its own failure.
		assert(
			s.calls.load <= 1 + s.failures.load,
			"stripe-loaded-once-per-failure",
			JSON.stringify(s.calls),
		);
		assert(
			s.calls.create <= 1 + s.failures.create,
			"intent-created-once-per-failure",
			JSON.stringify(s),
		);
		assert(
			s.calls.prepare <= s.intents.length + s.failures.prepare,
			"element-prepared-once-per-intent-or-failure",
			JSON.stringify(s),
		);
		assert(
			s.calls.confirm <= w.state.confirms,
			"confirm-only-when-pressed",
			JSON.stringify(s),
		);
		assert(
			s.calls.complete <= s.confirmsSucceeded + s.failures.complete,
			"complete-once-per-payment-or-failure",
			JSON.stringify(s),
		);
		assert(
			s.calls.complete === 0 || s.confirmsSucceeded > 0,
			"complete-only-after-payment",
			JSON.stringify(s),
		);
		// Completion and the element always use the intent this machine made.
		const created = s.intents[0];
		for (const pi of s.completedWith) {
			expect(pi, "complete-uses-created-intent").toEqual(created ?? "<none>");
		}
		for (const secret of s.preparedWith) {
			assert(
				s.intents.some((id) => `${id}_secret` === secret),
				"element-uses-created-intent",
				secret,
			);
		}
		if (s.state === "succeeded") {
			expect(s.success, "succeeded-notifies").toEqual(1);
		}
		if (s.state === "cancelled") {
			expect(s.cancel, "cancelled-notifies").toEqual(1);
		}
		// While running with nothing in flight, the member has something to press.
		if (!s.stopped && s.pending === 0) {
			const p = workshopCheckoutPresentation[s.state];
			const terminal = s.state === "succeeded" || s.state === "cancelled";
			assert(
				terminal || !p.confirmDisabled || p.showRetry,
				"not-stuck",
				JSON.stringify(s),
			);
		}
		// Once Stripe took the payment, the only way forward is completing
		// the registration: a cancel would close the dialog with the member
		// charged and unregistered.
		expect(s.cancelledAfterPaid, "no-cancel-after-payment-taken").toEqual(
			false,
		);
	},
});
