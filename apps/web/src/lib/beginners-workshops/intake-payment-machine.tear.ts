/**
 * Tear model of the Intake page's payment orchestration (ALE-447).
 *
 * Drives the real `intakePaymentMachine` through seeded sequences of page
 * reloads, retries, mounts and start-payment answers (the start POST is a
 * deferred promise the test settles), and checks the rules its moduledoc
 * promises: nothing starts before mount, at most one automatic start per
 * instance, the widget only ever shows the session the last start opened, and
 * the footer never words a stale outcome against Phoenix's view.
 *
 * Run: `pnpm --filter @dhc/web test:tear` (needs Bun on PATH).
 */
import type {
	BeginnersIntakePage,
	BeginnersIntakeWorkshop,
} from "@dhc/api-client";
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
import type { IntakePaymentStart } from "./intake-payment-machine.js";

// Loaded after the `#lib/*` resolver above is registered: Bun does not map
// the subpath import's `.js` specifiers onto the `.ts` sources by itself.
const { intakePaymentMachine, intakePaymentView, intakeRoute } =
	await import("./intake-payment-machine.js");

const workshop: BeginnersIntakeWorkshop = {
	date: "2026-12-20",
	startTime: "10:00",
	endTime: "13:00",
	venue: "Hall",
	destinationText: null,
	destinationProvider: null,
	destinationPlaceId: null,
};

const page = (
	state: BeginnersIntakePage["state"],
	action: BeginnersIntakePage["action"],
): BeginnersIntakePage => ({
	state,
	action,
	closedReason: state === "closed" ? "payment_closed" : null,
	firstName: "Ada",
	workshop,
	feeCents: 5000,
});

// Phoenix's views of one Intake, by name.
const PAGES = {
	pay: () => page("pay", "pay"),
	resume: () => page("pay", "continue_payment"),
	inProgress: () => page("payment_in_progress", "check_again"),
	paid: () => page("paid", "none"),
	full: () => page("full", "check_again"),
	closed: () => page("closed", "none"),
	confirm: () => page("confirm", "confirm"),
} as const;
type PageName = keyof typeof PAGES;

type Outcome = "ok" | "refused" | "throws" | "redirect";
type Act =
	| { op: "mount" }
	| { op: "page"; name: PageName }
	| { op: "retry" }
	| { op: "refresh" }
	| { op: "answer"; outcome: Outcome };

type Pending = {
	resolve: (answer: IntakePaymentStart) => void;
	reject: (error: Error) => void;
};
/** What the host records about the real actor between steps. */
type Recorder = {
	pending: Pending[];
	starts: number;
	startsBeforeMount: number;
	mounted: boolean;
	sessions: string[];
	page: PageName;
	/** Sessions the widget showed and then stopped showing. */
	spent: Set<string>;
	shown: string | null;
	remounted: string | null;
};
type App = Recorder & { actor: Actor<typeof intakePaymentMachine> };

type Snap = {
	value: unknown;
	route: string;
	footer: string;
	refusal: string | null;
	session: string | null;
	pendingStarts: number;
	starts: number;
	startsBeforeMount: number;
	lastSession: string | null;
	page: PageName;
	remounted: string | null;
};

const intake = host<App, Act, null, Snap>({
	open: () => {
		const recorder: Recorder = {
			pending: [],
			starts: 0,
			startsBeforeMount: 0,
			mounted: false,
			sessions: [],
			page: "pay",
			spent: new Set(),
			shown: null,
			remounted: null,
		};
		const machine = intakePaymentMachine.provide({
			actors: {
				startPayment: fromPromise<IntakePaymentStart, void>(
					() =>
						new Promise<IntakePaymentStart>((resolve, reject) => {
							recorder.starts += 1;
							if (!recorder.mounted) recorder.startsBeforeMount += 1;
							recorder.pending.push({ resolve, reject });
						}),
				),
			},
			// The refresh timer is not under test; keep it out of the trial.
			delays: { refreshDelay: 1_000_000_000 },
		});
		const actor = createActor(machine, {
			input: { page: PAGES.pay(), refreshMs: 3000 },
		});
		actor.start();
		return Object.assign(recorder, { actor });
	},
	act: async (app, a) => {
		switch (a.op) {
			case "mount":
				app.mounted = true;
				app.actor.send({ type: "MOUNTED" });
				break;
			case "page":
				app.page = a.name;
				app.actor.send({ type: "PAGE", page: PAGES[a.name]() });
				break;
			case "retry":
				app.actor.send({ type: "RETRY" });
				break;
			case "refresh":
				app.actor.send({ type: "REFRESH" });
				break;
			case "answer": {
				const next = app.pending.shift();
				if (!next) break;
				if (a.outcome === "ok") {
					const id = `cs_${app.sessions.length + 1}`;
					app.sessions.push(id);
					next.resolve({
						ok: true,
						clientSecret: `${id}_secret`,
						sessionId: id,
					});
				} else if (a.outcome === "refused") {
					next.resolve({ ok: false, error: "The workshop is full." });
				} else if (a.outcome === "redirect") {
					next.resolve(undefined);
				} else {
					next.reject(new Error("network"));
				}
				break;
			}
		}
		// Let the promise actor's settlement reach the machine.
		await new Promise((r) => setTimeout(r, 0));
		const footer = intakePaymentView(app.actor.getSnapshot()).footer;
		const shown = footer.kind === "checkout" ? footer.session.sessionId : null;
		if (shown !== app.shown) {
			if (app.shown !== null) app.spent.add(app.shown);
			if (shown !== null && app.spent.has(shown)) app.remounted = shown;
			app.shown = shown;
		}
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor.getSnapshot();
		const view = intakePaymentView(snapshot);
		return {
			value: snapshot.value,
			route: intakeRoute(snapshot.context.page),
			footer:
				view.footer.kind +
				("busy" in view.footer && view.footer.busy ? ":busy" : ""),
			refusal: view.refusal,
			session:
				view.footer.kind === "checkout" ? view.footer.session.sessionId : null,
			pendingStarts: app.pending.length,
			starts: app.starts,
			startsBeforeMount: app.startsBeforeMount,
			lastSession: app.sessions.at(-1) ?? null,
			page: app.page,
			remounted: app.remounted,
		};
	},
	close: (app) => {
		app.actor.stop();
	},
});

type State = { retries: number; mounted: boolean };

export default test<Act, State, { intake: typeof intake }>({
	id: "intake-payment",
	maxSteps: 10,
	concurrency: 2,
	allowPending: true,
	hosts: { intake },
	state: () => ({ retries: 0, mounted: false }),
	choices(w): Choice<Act>[] {
		const pending = w.snapshots.intake?.pendingStarts ?? 0;
		const list: Choice<Act>[] = [
			choice<Act>({ op: "page", name: "pay" }),
			choice<Act>({ op: "page", name: "resume" }),
			choice<Act>({ op: "page", name: "inProgress" }),
			choice<Act>({ op: "page", name: "paid" }),
			choice<Act>({ op: "page", name: "full" }),
			choice<Act>({ op: "page", name: "closed" }),
			choice<Act>({ op: "page", name: "confirm" }),
			choice<Act>({ op: "retry" }),
			choice<Act>({ op: "refresh" }),
		];
		if (!w.state.mounted) list.push(choice<Act>({ op: "mount" }, 3));
		if (pending > 0) {
			for (const outcome of ["ok", "refused", "throws", "redirect"] as const) {
				list.push(choice<Act>({ op: "answer", outcome }, 2));
			}
		}
		return list;
	},
	act(w, a) {
		if (a.op === "retry") w.state.retries += 1;
		if (a.op === "mount") w.state.mounted = true;
		w.hosts.intake.send(a);
	},
	check(w) {
		const s = w.snapshots.intake;
		expect(s.startsBeforeMount, "no-start-before-mount").toEqual(0);
		assert(
			s.starts <= 1 + w.state.retries,
			"one-automatic-start",
			`${s.starts} starts with ${w.state.retries} retries`,
		);
		expect(s.remounted, "never-remounts-a-spent-session").toEqual(null);
		if (s.session !== null) {
			assert(
				s.session === s.lastSession,
				"checkout-shows-last-session",
				`${s.session} shown after ${s.lastSession} opened`,
			);
			expect(s.route, "checkout-only-while-paying").toEqual("pay");
		}
		// Once Phoenix says the place is paid or the Intake closed, no start
		// refusal is worded beside it. (A `full` view keeps one on purpose: the
		// unit test "a view change mid-POST never cancels the start".)
		if (s.page === "paid" || s.page === "closed") {
			expect(s.refusal, "no-refusal-once-concluded").toEqual(null);
		}
		// While the view asks for payment and no start is in flight, the person
		// always has something to press (or is being redirected away).
		const redirecting = JSON.stringify(s.value).includes("redirecting");
		if (
			w.state.mounted &&
			s.route === "pay" &&
			s.pendingStarts === 0 &&
			!redirecting
		) {
			assert(
				s.footer !== "loading",
				"pay-view-not-stuck-loading",
				JSON.stringify(s),
			);
		}
	},
});
