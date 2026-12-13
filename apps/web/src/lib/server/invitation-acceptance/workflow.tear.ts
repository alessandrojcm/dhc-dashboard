/**
 * Tear model of the SvelteKit Invitation Acceptance boundary (GH-509).
 *
 * One browser (one cookie jar) sends route loads and remote commands, up to
 * two at once, against a small fake Phoenix that keeps one session per
 * handle. Each request reads the jar when it starts and writes the cookies
 * its outcome asks for when its response arrives, as a browser does. The
 * rules checked come from AGENTS.md and `decision.ts`: the proof is cleared
 * only when Phoenix says the flow is accepted (a dead handle stays until the
 * next verification overwrites it or it expires), never a live or newer
 * handle, and success is only ever reached on Phoenix's word.
 *
 * Run: `npx tear test src/lib/server/invitation-acceptance/workflow.tear.ts`
 * from `apps/web` (needs Bun on PATH).
 */
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { isHttpError, isRedirect } from "@sveltejs/kit";
import "../../testing/bun-lib-imports.js";
import type {
	AcceptanceApiResult,
	InvitationAcceptanceStatus,
} from "../../invitation-acceptance/vocabulary.js";
import type {
	AcceptanceCookieStore,
	InvitationAcceptanceApi,
	PricingApiResult,
} from "./ports.js";

const workflow = await import("./workflow.js");
const { applyInvitationRouteOutcome, applyRouteEffects } =
	await import("./apply.js");
const { readInvitationPricing } = await import("./pricing-query.js");

type SubmitAnswer = "accept" | "pending" | "decline" | "down" | "network";
type Op = {
	name:
		| "verify"
		| "show"
		| "continue"
		| "resume"
		| "restartDiscord"
		| "pricing"
		| "submit";
	answer?: SubmitAnswer;
};
type Act =
	| { op: "request"; request: Op; lag: number }
	| { op: "oauth" }
	| { op: "expire" };

type Session = { state: InvitationAcceptanceStatus; alive: boolean };

/** What the browser sees after one request. */
type Completed = {
	request: string;
	proof: string | undefined;
	/** Phoenix's view of that handle when it answered. */
	answeredState: InvitationAcceptanceStatus | "dead" | "none";
	route: string;
};

/** Phoenix's view of the request's handle when it answered. */
type Seen = { state: Completed["answeredState"] };

type App = {
	jar: string | undefined;
	sessions: Map<string, Session>;
	next: number;
	violations: string[];
	completed: Completed[];
};

const tick = async (n: number) => {
	for (let i = 0; i < n; i += 1) await Promise.resolve();
};

const viewOf = (
	session: Session | undefined,
	httpStatus = 200,
): AcceptanceApiResult => {
	if (!session?.alive)
		return {
			kind: "view",
			httpStatus: 409,
			view: { state: "restartVerification" },
		};
	return {
		kind: "view",
		httpStatus,
		view: {
			state: session.state,
			invitationEmail: "invitee@example.com",
			retryAllowed: session.state === "paymentPending" ? true : undefined,
		},
	};
};

/** A fake Phoenix that follows `OnboardingController`'s answers. */
function fakePhoenix(app: App, lag: number, submit: SubmitAnswer, seen: Seen) {
	const find = (proof: string | undefined) => {
		const session = proof === undefined ? undefined : app.sessions.get(proof);
		seen.state =
			proof === undefined ? "none" : session?.alive ? session.state : "dead";
		return session;
	};
	const mark = (session: Session) => {
		seen.state = session.alive ? session.state : "dead";
	};
	const api: InvitationAcceptanceApi = {
		async verify(proof) {
			await tick(lag);
			const existing = find(proof);
			if (existing?.alive && existing.state !== "awaitingDiscord") {
				// `open/4` refuses once the attempt has passed OAuth.
				return {
					result: {
						kind: "view",
						httpStatus: 422,
						view: { state: "restartVerification" },
					},
					issuedProof: undefined,
				};
			}
			if (proof !== undefined && existing?.alive) {
				// `open/4` resumes the live pre-OAuth Continuation.
				return { result: viewOf(existing), issuedProof: proof };
			}
			for (const session of app.sessions.values()) session.alive = false;
			app.next += 1;
			const handle = `h${app.next}`;
			app.sessions.set(handle, { state: "awaitingDiscord", alive: true });
			return { result: viewOf(app.sessions.get(handle)), issuedProof: handle };
		},
		async show(proof) {
			await tick(lag);
			return viewOf(find(proof));
		},
		async continueAcceptance(proof) {
			await tick(lag);
			const session = find(proof);
			if (session?.alive && session.state === "discordVerified") {
				session.state = "paymentReady";
				mark(session);
				return viewOf(session);
			}
			return viewOf(session, 409);
		},
		async submitPayment(proof) {
			await tick(lag);
			const session = find(proof);
			if (!session?.alive || session.state !== "paymentReady")
				return viewOf(session, 409);
			switch (submit) {
				case "accept":
					session.state = "accepted";
					mark(session);
					return viewOf(session);
				case "pending":
					session.state = "paymentPending";
					mark(session);
					return viewOf(session);
				case "decline":
					// A terminal decline fails the Continuation synchronously.
					session.alive = false;
					mark(session);
					return {
						kind: "view",
						httpStatus: 402,
						view: { state: "restartVerification" },
					};
				case "down":
					return { kind: "rejected", httpStatus: 503, detail: "recovery" };
				case "network":
					return { kind: "unavailable", reason: "timeout" };
			}
		},
		async retry(proof) {
			await tick(lag);
			const session = find(proof);
			if (session?.alive && session.state === "paymentPending") {
				session.state = "accepted";
				mark(session);
				return viewOf(session);
			}
			return viewOf(session, 409);
		},
		async cancelDiscord(proof) {
			await tick(lag);
			const session = find(proof);
			if (
				session?.alive &&
				(session.state === "awaitingDiscord" ||
					session.state === "discordVerified")
			) {
				// `cancel_discord/1` terminalizes the Continuation and answers restart.
				session.alive = false;
				mark(session);
				return {
					kind: "view",
					httpStatus: 200,
					view: { state: "restartVerification" },
				};
			}
			return viewOf(session, 409);
		},
		async previewPricing(proof): Promise<PricingApiResult> {
			await tick(lag);
			const session = find(proof);
			if (session?.alive && session.state === "paymentReady") {
				const amount = { amount: 1, currency: "EUR" as const, precision: 2 };
				return {
					kind: "pricing",
					pricing: {
						proratedPrice: amount,
						proratedMonthlyPrice: amount,
						proratedAnnualPrice: amount,
						monthlyFee: amount,
						annualFee: amount,
						monthlyBillingStart: "2027-01-01",
						annualBillingStart: "2027-01-07",
					},
				};
			}
			return viewOf(session, 409);
		},
	};
	return api;
}

type Write = { type: "set"; proof: string } | { type: "clear" };

/** SvelteKit's request-local cookies: reads see the request, writes go on the response. */
function requestCookies(proof: string | undefined) {
	let current = proof;
	const writes: Write[] = [];
	const cookies: AcceptanceCookieStore = {
		readProof: () => current,
		storeProof(next) {
			current = next;
			writes.push({ type: "set", proof: next });
		},
		clearProof(expected) {
			if (current !== expected) return;
			current = undefined;
			writes.push({ type: "clear" });
		},
		storeSignInPrefill() {},
	};
	return { cookies, writes };
}

async function runRequest(
	app: App,
	request: Op,
	lag: number,
	cookies: AcceptanceCookieStore,
	seen: Seen,
): Promise<string> {
	const submit = request.answer ?? "accept";
	const deps = { api: fakePhoenix(app, lag, submit, seen), cookies };
	const options = { cookies, invitationId: "inv-1" };
	try {
		if (request.name === "submit") {
			const outcome = await workflow.submitInvitationPayment(deps, {
				nextOfKinName: "Kin",
				nextOfKinPhone: "+353000",
				mandateContext: { ipAddress: "127.0.0.1" },
			});
			if (outcome.type === "PAYMENT_FAILED") {
				applyRouteEffects(outcome.effects, cookies);
				return outcome.recoverable ? "failed:recoverable" : "failed:terminal";
			}
			applyInvitationRouteOutcome(outcome, { ...options, mode: "redirect" });
		}
		switch (request.name) {
			case "verify": {
				const outcome = await workflow.verifyInvitationCredentials(deps, {
					invitationId: "inv-1",
					email: "invitee@example.com",
					dateOfBirth: "2000-01-01",
				});
				if (outcome.type === "SHOW" || outcome.type === "REDIRECT_TO_SUCCESS")
					return applyInvitationRouteOutcome(outcome, {
						...options,
						mode: "redirect",
					});
				applyRouteEffects(outcome.effects, cookies);
				return outcome.type === "VERIFIED"
					? "verified"
					: `refused:${outcome.reason}`;
			}
			case "show": {
				const view = applyInvitationRouteOutcome(
					await workflow.readInvitationPage(deps),
					{ ...options, mode: "render" },
				);
				return `render:${view.state}`;
			}
			case "continue":
				applyInvitationRouteOutcome(await workflow.continueToPayment(deps), {
					...options,
					mode: "redirect",
				});
				break;
			case "resume":
				applyInvitationRouteOutcome(
					await workflow.resumeInvitationAcceptance(deps),
					{ ...options, mode: "redirect" },
				);
				break;
			case "restartDiscord":
				applyInvitationRouteOutcome(
					await workflow.restartDiscordVerification(deps),
					{ ...options, mode: "redirect" },
				);
				break;
			case "pricing":
				await readInvitationPricing(deps);
				return "pricing";
		}
		return "returned";
	} catch (thrown) {
		if (isRedirect(thrown))
			return thrown.location.endsWith("/success") ? "success" : "page";
		if (isHttpError(thrown)) return `error:${thrown.status}`;
		throw thrown;
	}
}

const nameOf = (op: Op) =>
	op.answer === undefined ? op.name : `${op.name}:${op.answer}`;

type Snap = { jar: string | null; violations: string[] };

const browser = host<App, Act, string, Snap>({
	open: () => ({
		jar: undefined,
		sessions: new Map(),
		next: 0,
		violations: [],
		completed: [],
	}),
	act: async (app, a) => {
		if (a.op === "oauth") {
			const session = app.jar ? app.sessions.get(app.jar) : undefined;
			if (session?.alive && session.state === "awaitingDiscord")
				session.state = "discordVerified";
			return "oauth";
		}
		if (a.op === "expire") {
			for (const session of app.sessions.values()) session.alive = false;
			return "expired";
		}
		const proof = app.jar;
		const { cookies, writes } = requestCookies(proof);
		const seen: Seen = {
			state: proof === undefined ? "none" : "dead",
		};
		const route = await runRequest(app, a.request, a.lag, cookies, seen);
		const answeredState = seen.state;
		const name = nameOf(a.request);

		if (route === "success" && answeredState !== "accepted")
			app.violations.push(`success-without-accepted:${name}:${answeredState}`);

		// The response reaches the browser: apply its cookie writes in order.
		for (const write of writes) {
			if (write.type === "set") {
				app.jar = write.proof;
				continue;
			}
			if (answeredState !== "accepted")
				app.violations.push(
					`cleared-before-acceptance:${name}:${answeredState}`,
				);
			if (proof === undefined)
				app.violations.push(`cleared-without-proof:${name}`);
			else if (app.jar !== undefined && app.jar !== proof)
				app.violations.push(`cleared-newer-proof:${name}`);
			const held = app.jar ? app.sessions.get(app.jar) : undefined;
			if (held?.alive && held.state !== "accepted")
				app.violations.push(`cleared-live-handle:${name}:${held.state}`);
			app.jar = undefined;
		}
		// A dead handle may stay (the next verification overwrites it, or it
		// expires); an accepted one must not. Pricing is a query and cannot
		// write cookies.
		if (
			name !== "pricing" &&
			proof !== undefined &&
			app.jar === proof &&
			answeredState === "accepted"
		)
			app.violations.push(`kept-accepted-handle:${name}`);

		app.completed.push({ request: name, proof, answeredState, route });
		return route;
	},
	observe: (app) => ({ jar: app.jar ?? null, violations: app.violations }),
});

const REQUESTS: Op[] = [
	{ name: "verify" },
	{ name: "show" },
	{ name: "continue" },
	{ name: "resume" },
	{ name: "restartDiscord" },
	{ name: "pricing" },
	{ name: "submit", answer: "accept" },
	{ name: "submit", answer: "pending" },
	{ name: "submit", answer: "decline" },
	{ name: "submit", answer: "down" },
	{ name: "submit", answer: "network" },
];

export default test<Act, Record<string, never>, { browser: typeof browser }>({
	id: "invitation-acceptance-workflow",
	maxSteps: 14,
	concurrency: 2,
	hosts: { browser },
	state: () => ({}),
	choices(): Choice<Act>[] {
		const list: Choice<Act>[] = [
			choice<Act>({ op: "oauth" }, 3),
			choice<Act>({ op: "expire" }),
		];
		for (const request of REQUESTS) {
			for (const lag of [0, 2]) {
				const weight = request.name === "verify" ? 2 : 1;
				list.push(choice<Act>({ op: "request", request, lag }, weight));
			}
		}
		return list;
	},
	act(w, a) {
		w.hosts.browser.send(a);
	},
	check(w) {
		const violations = w.snapshots.browser.violations;
		// HTTP has no conditional delete, so the only clear is the accepted
		// one; a dead handle is left for the next verification to overwrite.
		assert(
			violations.length === 0,
			"cookie-follows-phoenix",
			violations.join(", "),
		);
	},
});
