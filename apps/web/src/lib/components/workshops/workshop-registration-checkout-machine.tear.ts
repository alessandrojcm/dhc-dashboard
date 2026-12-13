/**
 * Tear model of public regular-Workshop registration's embedded Checkout
 * (ALE-447): the real `workshopRegistrationCheckoutMachine` invoking the real
 * `embeddedCheckoutWidget` actor over a fake Stripe whose
 * `initEmbeddedCheckout` is a deferred promise the test settles.
 *
 * The first step picks the input (Stripe configured or not, session present
 * or not). Checks the moduledoc's promises: nothing loads before mount, and
 * never without a key or a session; at most one Stripe widget exists and
 * none outlives `collecting` or the actor; a retry only follows a failure
 * and reuses the same session; Stripe's completion changes nothing (the
 * session redirects); a mounted checkout is never stuck loading.
 *
 * Run: `npx tear test src/lib/components/workshops/workshop-registration-checkout-machine.tear.ts --runs 300`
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
import { createActor, type Actor } from "xstate";
import "../../testing/bun-lib-imports.js";
import type { EmbeddedCheckoutWidget } from "../../stripe/embedded-checkout-widget.js";

const { embeddedCheckoutWidget } =
	await import("../../stripe/embedded-checkout-widget.js");
const {
	workshopRegistrationCheckoutMachine,
	workshopRegistrationCheckoutView,
} = await import("./workshop-registration-checkout-machine.js");

type FakeWidget = {
	mounted: boolean;
	destroyed: boolean;
	onComplete: (() => void) | undefined;
};

type Act =
	| { op: "configure"; stripe: boolean; session: boolean }
	| { op: "mount" }
	| { op: "retry" }
	| { op: "stop" }
	| { op: "container"; present: boolean }
	| { op: "create"; outcome: "ok" | "reject" | "mountThrows" }
	| { op: "complete" };

type App = {
	actor: Actor<typeof workshopRegistrationCheckoutMachine> | undefined;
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
	secrets: string[];
	lastPhase: string;
	input: { stripe: boolean; session: boolean } | undefined;
	initFailures: number;
	completionMoved: boolean;
};

type Snap = {
	configured: boolean;
	stripe: boolean;
	session: boolean;
	phase: string;
	collecting: boolean;
	stopped: boolean;
	mountedHost: boolean;
	creates: number;
	createsBeforeMount: number;
	pendingCreates: number;
	live: number;
	liveMounted: number;
	initFailures: number;
	secrets: string[];
	completionMoved: boolean;
	/** The view offers a retry control that the machine would not accept. */
	deadRetry: boolean;
};

// SAFETY: the fake widget never reads its container; any object stands in.
const container = {} as HTMLElement;

const settle = () => new Promise((done) => setTimeout(done, 0));

function start(app: App, input: { stripe: boolean; session: boolean }) {
	const machine = workshopRegistrationCheckoutMachine.provide({
		actors: {
			widget: embeddedCheckoutWidget(
				(options) =>
					new Promise<EmbeddedCheckoutWidget>((resolve, reject) => {
						if (!app.mountedHost) app.createsBeforeMount += 1;
						app.secrets.push(options.clientSecret ?? "");
						app.pendingCreates.push({ options, resolve, reject });
					}),
				() => (app.containerPresent ? container : undefined),
			),
		},
	});
	const actor = createActor(machine, {
		input: {
			clientSecret: input.session ? "cs_1_secret" : null,
			stripeConfigured: input.stripe,
		},
	});
	actor.subscribe((snapshot) => {
		const phase = workshopRegistrationCheckoutView(snapshot).phase;
		if (phase !== app.lastPhase && phase === "initFailed") {
			app.initFailures += 1;
		}
		app.lastPhase = phase;
	});
	actor.start();
	app.actor = actor;
	app.input = input;
}

const registration = host<App, Act, null, Snap>({
	open: () => ({
		actor: undefined,
		mountedHost: false,
		containerPresent: true,
		stopped: false,
		createsBeforeMount: 0,
		pendingCreates: [],
		widgets: [],
		secrets: [],
		lastPhase: "",
		input: undefined,
		initFailures: 0,
		completionMoved: false,
	}),
	act: async (app, a) => {
		const actor = app.actor;
		if (a.op === "configure") {
			if (!actor) start(app, a);
		} else if (!actor) {
			// Nothing to drive until the input is chosen.
		} else if (a.op === "mount") {
			app.mountedHost = true;
			actor.send({ type: "MOUNTED" });
		} else if (a.op === "retry") {
			actor.send({ type: "RETRY" });
		} else if (a.op === "stop") {
			app.stopped = true;
			actor.stop();
		} else if (a.op === "container") {
			app.containerPresent = a.present;
		} else if (a.op === "create") {
			const next = app.pendingCreates.shift();
			if (next && a.outcome === "reject") {
				next.reject(new Error("stripe: secret leaked here"));
			} else if (next) {
				const widget: FakeWidget = {
					mounted: false,
					destroyed: false,
					onComplete: next.options.onComplete,
				};
				app.widgets.push(widget);
				next.resolve({
					mount: () => {
						if (a.outcome === "mountThrows") throw new Error("mount failed");
						widget.mounted = true;
					},
					destroy: () => {
						widget.destroyed = true;
					},
				});
			}
		} else {
			const widget = app.widgets.at(-1);
			if (widget?.mounted && !widget.destroyed) {
				const before = JSON.stringify(actor.getSnapshot().value);
				widget.onComplete?.();
				if (JSON.stringify(actor.getSnapshot().value) !== before) {
					app.completionMoved = true;
				}
			}
		}
		await settle();
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor?.getSnapshot();
		const live = app.widgets.filter((w) => !w.destroyed);
		return {
			configured: !!snapshot,
			stripe: app.input?.stripe ?? false,
			session: app.input?.session ?? false,
			phase: snapshot ? workshopRegistrationCheckoutView(snapshot).phase : "",
			collecting: !app.stopped && !!snapshot && snapshot.matches("collecting"),
			stopped: app.stopped,
			mountedHost: app.mountedHost,
			creates: app.widgets.length + app.pendingCreates.length,
			createsBeforeMount: app.createsBeforeMount,
			pendingCreates: app.pendingCreates.length,
			live: live.length,
			liveMounted: live.filter((w) => w.mounted).length,
			initFailures: app.initFailures,
			secrets: [...app.secrets],
			completionMoved: app.completionMoved,
			deadRetry:
				!!snapshot &&
				workshopRegistrationCheckoutView(snapshot).retry !== null &&
				!snapshot.can({ type: "RETRY" }),
		};
	},
	close: (app) => {
		app.actor?.stop();
	},
});

type State = Record<string, never>;

export default test<Act, State, { registration: typeof registration }>({
	id: "workshop-registration-checkout",
	maxSteps: 12,
	concurrency: 2,
	allowPending: true,
	hosts: { registration },
	state: () => ({}),
	choices(w): Choice<Act>[] {
		const s = w.snapshots.registration;
		if (!s?.configured) {
			return [
				choice<Act>({ op: "configure", stripe: true, session: true }, 4),
				choice<Act>({ op: "configure", stripe: false, session: true }),
				choice<Act>({ op: "configure", stripe: true, session: false }),
			];
		}
		const list: Choice<Act>[] = [
			choice<Act>({ op: "mount" }, s.mountedHost ? 1 : 3),
			choice<Act>({ op: "retry" }, 2),
			choice<Act>({ op: "stop" }),
			choice<Act>({ op: "container", present: false }),
			choice<Act>({ op: "container", present: true }),
			choice<Act>({ op: "complete" }, 2),
		];
		if (s.pendingCreates > 0) {
			list.push(choice<Act>({ op: "create", outcome: "ok" }, 4));
			list.push(choice<Act>({ op: "create", outcome: "reject" }));
			list.push(choice<Act>({ op: "create", outcome: "mountThrows" }));
		}
		return list;
	},
	act(w, a) {
		w.hosts.registration.send(a);
	},
	check(w) {
		const s = w.snapshots.registration;
		if (!s.configured) return;
		expect(s.createsBeforeMount, "nothing-loads-before-mount").toEqual(0);
		if (!s.stripe || !s.session) {
			expect(s.creates, "never-loads-when-unavailable").toEqual(0);
			expect(s.phase, "unavailable-is-terminal").toEqual(
				s.stripe ? "sessionMissing" : "paymentUnavailable",
			);
		}
		assert(s.live <= 1, "one-stripe-widget-at-a-time", JSON.stringify(s));
		if (!s.collecting) {
			expect(s.live, "no-widget-outside-collecting").toEqual(0);
		}
		if (!s.stopped && s.phase === "active") {
			expect(s.liveMounted, "active-shows-one-mounted-widget").toEqual(1);
		}
		assert(
			s.creates <= 1 + s.initFailures,
			"widget-recreated-only-after-failure",
			JSON.stringify(s),
		);
		for (const secret of s.secrets) {
			expect(secret, "same-session-every-time").toEqual("cs_1_secret");
		}
		expect(s.completionMoved, "completion-changes-nothing").toEqual(false);
		expect(s.deadRetry, "retry-control-works").toEqual(false);
		if (!s.stopped && s.mountedHost && s.pendingCreates === 0) {
			assert(s.phase !== "loading", "not-stuck", JSON.stringify(s));
		}
	},
});
