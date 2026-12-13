/**
 * Tear model of the Intake page's embedded Checkout (ALE-447): the real
 * `intakeCheckoutMachine` invoking the real `embeddedCheckoutWidget` actor
 * over a fake Stripe whose `initEmbeddedCheckout` is a deferred promise the
 * test settles.
 *
 * Checks the moduledocs' promises: nothing loads before mount; at most one
 * Stripe widget exists at a time and none outlives `collecting` or the actor
 * (Stripe allows one embedded Checkout per page); late widgets are destroyed
 * and late callbacks dropped; a retry only follows a failure; once Stripe
 * reports completion, payment collection never comes back and Phoenix is
 * asked once per press.
 *
 * Run: `npx tear test src/lib/components/beginners-workshops/intake-checkout-machine.tear.ts --runs 300`
 */
import {
	assert,
	choice,
	expect,
	host,
	test,
	type Choice,
} from "@anomaly/tear/mbt";
import type { StripeEmbeddedCheckoutOptions } from "@stripe/stripe-js";
import { createActor, fromPromise, type Actor } from "xstate";
import "../../testing/bun-lib-imports.js";
import type { EmbeddedCheckoutWidget } from "../../stripe/embedded-checkout-widget.js";

const { embeddedCheckoutWidget } =
	await import("../../stripe/embedded-checkout-widget.js");
const { intakeCheckoutMachine, intakeCheckoutView } =
	await import("./intake-checkout-machine.js");

type FakeWidget = {
	n: number;
	mounted: boolean;
	destroyed: boolean;
	onComplete: (() => void) | undefined;
};

type Act =
	| { op: "mount" }
	| { op: "retry" }
	| { op: "stop" }
	| { op: "container"; present: boolean }
	| { op: "create"; outcome: "ok" | "reject" | "mountThrows" }
	| { op: "complete"; which: "last" | "first" }
	| { op: "confirm"; ok: boolean };

type Recorder = {
	mountedHost: boolean;
	containerPresent: boolean;
	stopped: boolean;
	createsBeforeMount: number;
	pendingCreates: {
		options: StripeEmbeddedCheckoutOptions;
		resolve: (w: EmbeddedCheckoutWidget) => void;
		reject: (e: Error) => void;
	}[];
	widgets: FakeWidget[];
	/** Every phase the view has shown, in order. */
	phases: string[];
	initFailures: number;
	confirmCalls: number;
	confirmFailures: number;
	completedSeen: boolean;
	pendingConfirms: { resolve: () => void; reject: (e: Error) => void }[];
	lateCallbackMoved: boolean;
	mountedWhileNotCollecting: boolean;
};
type App = Recorder & { actor: Actor<typeof intakeCheckoutMachine> };

type Snap = {
	phase: string;
	collecting: boolean;
	stopped: boolean;
	mountedHost: boolean;
	creates: number;
	createsBeforeMount: number;
	pendingCreates: number;
	pendingConfirms: number;
	live: number;
	liveMounted: number;
	initFailures: number;
	confirmCalls: number;
	confirmFailures: number;
	collectedAfterCompletion: boolean;
	lateCallbackMoved: boolean;
	mountedWhileNotCollecting: boolean;
	/** The view offers a retry control that the machine would not accept. */
	deadRetry: boolean;
};

// SAFETY: the fake widget never reads its container; any object stands in.
const container = {} as HTMLElement;

const settle = () => new Promise((done) => setTimeout(done, 0));

const intake = host<App, Act, null, Snap>({
	open: () => {
		const r: Recorder = {
			mountedHost: false,
			containerPresent: true,
			stopped: false,
			createsBeforeMount: 0,
			pendingCreates: [],
			widgets: [],
			phases: [],
			initFailures: 0,
			confirmCalls: 0,
			confirmFailures: 0,
			completedSeen: false,
			pendingConfirms: [],
			lateCallbackMoved: false,
			mountedWhileNotCollecting: false,
		};
		const machine = intakeCheckoutMachine.provide({
			actors: {
				widget: embeddedCheckoutWidget(
					(options) =>
						new Promise<EmbeddedCheckoutWidget>((resolve, reject) => {
							if (!r.mountedHost) r.createsBeforeMount += 1;
							r.pendingCreates.push({ options, resolve, reject });
						}),
					() => (r.containerPresent ? container : undefined),
				),
				confirm: fromPromise(
					() =>
						new Promise<void>((resolve, reject) => {
							r.confirmCalls += 1;
							r.pendingConfirms.push({ resolve, reject });
						}),
				),
			},
		});
		const actor = createActor(machine, {
			input: { clientSecret: "cs_1_secret" },
		});
		actor.subscribe((snapshot) => {
			const phase = intakeCheckoutView(snapshot).phase;
			if (r.phases.at(-1) !== phase) {
				r.phases.push(phase);
				if (phase === "initFailed") r.initFailures += 1;
				if (phase === "confirming") r.completedSeen = true;
			}
		});
		actor.start();
		return Object.assign(r, { actor });
	},
	act: async (app, a) => {
		switch (a.op) {
			case "mount":
				app.mountedHost = true;
				app.actor.send({ type: "MOUNTED" });
				break;
			case "retry":
				app.actor.send({ type: "RETRY" });
				break;
			case "stop":
				app.stopped = true;
				app.actor.stop();
				break;
			case "container":
				app.containerPresent = a.present;
				break;
			case "create": {
				const next = app.pendingCreates.shift();
				if (!next) break;
				if (a.outcome === "reject") {
					next.reject(new Error("stripe: secret leaked here"));
					break;
				}
				const widget: FakeWidget = {
					n: app.widgets.length,
					mounted: false,
					destroyed: false,
					onComplete: next.options.onComplete,
				};
				app.widgets.push(widget);
				next.resolve({
					mount: () => {
						if (a.outcome === "mountThrows") throw new Error("mount failed");
						if (!app.actor.getSnapshot().matches("collecting")) {
							app.mountedWhileNotCollecting = true;
						}
						widget.mounted = true;
					},
					destroy: () => {
						widget.destroyed = true;
					},
				});
				break;
			}
			case "complete": {
				const widget =
					a.which === "last" ? app.widgets.at(-1) : app.widgets.at(0);
				if (!widget?.mounted) break;
				const wasDestroyed = widget.destroyed;
				const before = JSON.stringify(app.actor.getSnapshot().value);
				widget.onComplete?.();
				const after = JSON.stringify(app.actor.getSnapshot().value);
				// Stripe should not call back a destroyed widget, but if it
				// does the adapter promises to drop it.
				if (wasDestroyed && before !== after) app.lateCallbackMoved = true;
				break;
			}
			case "confirm": {
				const next = app.pendingConfirms.shift();
				if (!next) break;
				if (a.ok) next.resolve();
				else {
					app.confirmFailures += 1;
					next.reject(new Error("phoenix"));
				}
				break;
			}
		}
		await settle();
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor.getSnapshot();
		const live = app.widgets.filter((w) => !w.destroyed);
		const firstConfirming = app.phases.indexOf("confirming");
		return {
			phase: intakeCheckoutView(snapshot).phase,
			collecting: !app.stopped && snapshot.matches("collecting"),
			stopped: app.stopped,
			mountedHost: app.mountedHost,
			creates: app.widgets.length + app.pendingCreates.length,
			createsBeforeMount: app.createsBeforeMount,
			pendingCreates: app.pendingCreates.length,
			pendingConfirms: app.pendingConfirms.length,
			live: live.length,
			liveMounted: live.filter((w) => w.mounted).length,
			initFailures: app.initFailures,
			confirmCalls: app.confirmCalls,
			confirmFailures: app.confirmFailures,
			collectedAfterCompletion:
				firstConfirming >= 0 &&
				app.phases
					.slice(firstConfirming)
					.some((p) => p === "loading" || p === "active" || p === "initFailed"),
			lateCallbackMoved: app.lateCallbackMoved,
			mountedWhileNotCollecting: app.mountedWhileNotCollecting,
			deadRetry:
				intakeCheckoutView(snapshot).retry !== null &&
				!snapshot.can({ type: "RETRY" }),
		};
	},
	close: (app) => {
		app.actor.stop();
	},
});

type State = Record<string, never>;

export default test<Act, State, { intake: typeof intake }>({
	id: "intake-checkout",
	maxSteps: 14,
	concurrency: 2,
	allowPending: true,
	hosts: { intake },
	state: () => ({}),
	choices(w): Choice<Act>[] {
		const s = w.snapshots.intake;
		const list: Choice<Act>[] = [
			choice<Act>({ op: "mount" }, s?.mountedHost ? 1 : 3),
			choice<Act>({ op: "retry" }, 2),
			choice<Act>({ op: "stop" }),
			choice<Act>({ op: "container", present: false }),
			choice<Act>({ op: "container", present: true }),
			choice<Act>({ op: "complete", which: "last" }, 2),
			choice<Act>({ op: "complete", which: "first" }),
		];
		if ((s?.pendingCreates ?? 0) > 0) {
			list.push(choice<Act>({ op: "create", outcome: "ok" }, 4));
			list.push(choice<Act>({ op: "create", outcome: "reject" }));
			list.push(choice<Act>({ op: "create", outcome: "mountThrows" }));
		}
		if ((s?.pendingConfirms ?? 0) > 0) {
			list.push(choice<Act>({ op: "confirm", ok: true }, 2));
			list.push(choice<Act>({ op: "confirm", ok: false }, 2));
		}
		return list;
	},
	act(w, a) {
		w.hosts.intake.send(a);
	},
	check(w) {
		const s = w.snapshots.intake;
		expect(s.createsBeforeMount, "nothing-loads-before-mount").toEqual(0);
		assert(s.live <= 1, "one-stripe-widget-at-a-time", JSON.stringify(s));
		if (!s.collecting) {
			expect(s.live, "no-widget-outside-collecting").toEqual(0);
		}
		if (!s.stopped && s.phase === "active") {
			expect(s.liveMounted, "active-shows-one-mounted-widget").toEqual(1);
		}
		expect(s.mountedWhileNotCollecting, "no-mount-after-stop").toEqual(false);
		assert(
			s.creates <= 1 + s.initFailures,
			"widget-recreated-only-after-failure",
			JSON.stringify(s),
		);
		expect(s.lateCallbackMoved, "late-callbacks-dropped").toEqual(false);
		expect(s.deadRetry, "retry-control-works").toEqual(false);
		expect(
			s.collectedAfterCompletion,
			"no-collection-after-completion",
		).toEqual(false);
		assert(
			s.confirmCalls <= 1 + s.confirmFailures,
			"phoenix-asked-once-per-failure",
			JSON.stringify(s),
		);
		// A running, mounted checkout with nothing in flight shows either the
		// widget, a retry, or Phoenix's answer.
		if (
			!s.stopped &&
			s.mountedHost &&
			s.pendingCreates === 0 &&
			s.pendingConfirms === 0
		) {
			assert(
				s.phase !== "loading" && s.phase !== "confirming",
				"not-stuck",
				JSON.stringify(s),
			);
		}
	},
});
