/**
 * Tear property tests for the server half of Invitation Acceptance (GH-509,
 * ADR 0024): for every Phoenix answer the boundary can see, the route
 * outcome, the cookie effects it requests and what `apply.ts` makes of them
 * agree with the rules in AGENTS.md and the moduledocs.
 */
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { isHttpError, isRedirect } from "@sveltejs/kit";
import { expect } from "vitest";
import {
	invitationAcceptanceStatuses,
	normalizeAcceptanceStatus,
	type AcceptanceApiResult,
	type AcceptanceView,
} from "#lib/invitation-acceptance/vocabulary.js";
import { presentAcceptanceStep } from "#lib/invitation-acceptance/presentation.js";
import type { PlanPricing } from "#lib/types.js";
import { applyInvitationRouteOutcome, applyRouteEffects } from "./apply";
import {
	decideInvitationRoute,
	type InvitationRouteOutcome,
	type RouteEffect,
} from "./decision";
import { readInvitationPricing } from "./pricing-query";
import type { PricingApiResult } from "./ports";
import { inMemoryAcceptanceApi, recordingCookieStore } from "./testing";
import {
	readInvitationPage,
	submitInvitationPayment,
	verifyInvitationCredentials,
} from "./workflow";

const status = gen.constantFrom(...invitationAcceptanceStatuses);
const viewStatus = gen.constantFrom(200, 201, 402, 409, 422, 500, 503);
const errorStatus = gen.constantFrom(400, 401, 402, 404, 409, 422, 500, 503);
const detail = gen.constantFrom(undefined, "", "Phoenix says no");

const view = gen
	.tuple(
		status,
		gen.constantFrom(undefined, "invitee@example.com", ""),
		gen.constantFrom(undefined, true, false),
		viewStatus,
	)
	.map(([state, invitationEmail, retryAllowed, httpStatus]) => {
		const safeView: AcceptanceView = { state };
		if (invitationEmail !== undefined)
			safeView.invitationEmail = invitationEmail;
		if (retryAllowed !== undefined) safeView.retryAllowed = retryAllowed;
		const result: AcceptanceApiResult = {
			kind: "view",
			httpStatus,
			view: safeView,
		};
		return result;
	});

const result = gen.oneOf(
	view,
	view,
	gen.tuple(errorStatus, detail).map(
		([httpStatus, d]): AcceptanceApiResult => ({
			kind: "rejected",
			httpStatus,
			detail: d,
		}),
	),
	gen
		.tuple(gen.constantFrom("timeout" as const, "network" as const), detail)
		.map(
			([reason, d]): AcceptanceApiResult => ({
				kind: "unavailable",
				reason,
				detail: d,
			}),
		),
	gen.tuple(gen.constantFrom(200, 204), detail).map(
		([httpStatus, d]): AcceptanceApiResult => ({
			kind: "unexpected_response",
			httpStatus,
			detail: d,
		}),
	),
);

const isRestartAnswer = (r: AcceptanceApiResult) =>
	(r.kind === "view" && r.view.state === "restartVerification") ||
	(r.kind === "rejected" && r.httpStatus === 409);

const clears = (effects: readonly RouteEffect[]) =>
	effects.some((e) => e.type === "clearAcceptanceProof");

propTest(
	"every Phoenix answer maps to exactly one documented route outcome",
	property(result, gen.bool(), (r, hasAcceptanceProof) => {
		const proof = hasAcceptanceProof ? "proof" : undefined;
		const outcome = decideInvitationRoute({ proof, result: r });
		if (!hasAcceptanceProof) {
			// Nothing was read, so nothing may be cleared.
			expect(outcome, "no proof restarts").toEqual({
				type: "RESTART_VERIFICATION",
				effects: [],
			});
			return;
		}
		if (r.kind === "view" && r.view.state === "accepted") {
			expect(outcome.type, "accepted redirects").toBe("REDIRECT_TO_SUCCESS");
			expect(outcome.effects, "accepted effects").toEqual([
				{
					type: "establishSignInHandoff",
					invitationEmail: r.view.invitationEmail,
				},
				{ type: "clearAcceptanceProof", proof: "proof" },
			]);
			return;
		}
		if (isRestartAnswer(r)) {
			expect(outcome, "restart leaves the dead handle").toEqual({
				type: "RESTART_VERIFICATION",
				effects: [],
			});
			return;
		}
		// Every other answer leaves the handle alone.
		expect(outcome.effects, "keeps proof").toEqual([]);
		switch (r.kind) {
			case "view":
				// The safe view is rendered untouched, whatever the HTTP status.
				expect(outcome, "show view").toEqual({
					type: "SHOW",
					view: r.view,
					effects: [],
				});
				break;
			case "unavailable":
				expect(outcome.type, "unavailable").toBe("UNAVAILABLE");
				break;
			case "unexpected_response":
				expect(outcome, "unexpected is 502").toMatchObject({
					type: "REJECTED",
					httpStatus: 502,
				});
				break;
			case "rejected":
				expect(outcome.type, "rejected by status").toBe(
					r.httpStatus >= 500 ? "UNAVAILABLE" : "REJECTED",
				);
				if (outcome.type === "REJECTED")
					expect(outcome.httpStatus, "status kept").toBe(r.httpStatus);
				break;
		}
	}),
);

propTest(
	"the decision is pure: same input, same outcome, input untouched",
	property(result, gen.bool(), (r, hasAcceptanceProof) => {
		const before = structuredClone(r);
		const proof = hasAcceptanceProof ? "proof" : undefined;
		const first = decideInvitationRoute({ proof, result: r });
		const second = decideInvitationRoute({ proof, result: r });
		expect(second, "same outcome").toEqual(first);
		expect(r, "input untouched").toEqual(before);
	}),
);

type Thrown =
	| { kind: "redirect"; location: string }
	| { kind: "error"; status: number };

function applyOutcome(
	outcome: InvitationRouteOutcome,
	mode: "render" | "redirect",
	cookies: ReturnType<typeof recordingCookieStore>["cookies"],
): { returned: AcceptanceView } | Thrown {
	try {
		const options = { cookies, invitationId: "inv-1" };
		if (mode === "redirect") {
			applyInvitationRouteOutcome(outcome, { ...options, mode });
			throw new Error("redirect mode returned");
		}
		return {
			returned: applyInvitationRouteOutcome(outcome, { ...options, mode }),
		};
	} catch (thrown) {
		if (isRedirect(thrown))
			return { kind: "redirect", location: thrown.location };
		if (isHttpError(thrown)) return { kind: "error", status: thrown.status };
		throw thrown;
	}
}

propTest(
	"applying an outcome sets the cookie exactly as requested and answers SvelteKit consistently",
	property(
		result,
		gen.constantFrom("render" as const, "redirect" as const),
		(r, mode) => {
			const outcome = decideInvitationRoute({
				proof: "proof",
				result: r,
			});
			const store = recordingCookieStore({ proof: "proof" });
			const answer = applyOutcome(outcome, mode, store.cookies);

			expect(store.proof, "cookie cleared iff requested").toBe(
				clears(outcome.effects) ? undefined : "proof",
			);
			expect(clears(outcome.effects), "cleared only on acceptance").toBe(
				outcome.type === "REDIRECT_TO_SUCCESS",
			);
			const prefill = store.effects.filter(
				(e) => e.type === "storeSignInPrefill",
			);
			expect(prefill.length, "prefill only on accepted with email").toBe(
				outcome.type === "REDIRECT_TO_SUCCESS" && outcome.view.invitationEmail
					? 1
					: 0,
			);

			switch (outcome.type) {
				case "REDIRECT_TO_SUCCESS":
					expect(answer, "success redirect").toEqual({
						kind: "redirect",
						location: "/members/signup/inv-1/success",
					});
					break;
				case "SHOW":
				case "RESTART_VERIFICATION":
					expect(answer, "render or back to page").toEqual(
						mode === "render"
							? {
									returned:
										outcome.type === "SHOW"
											? outcome.view
											: { state: "restartVerification" },
								}
							: { kind: "redirect", location: "/members/signup/inv-1" },
					);
					break;
				case "UNAVAILABLE":
					expect(answer, "503").toEqual({ kind: "error", status: 503 });
					break;
				case "REJECTED":
					expect(answer, "rejected status").toEqual({
						kind: "error",
						status: outcome.httpStatus,
					});
					break;
			}
		},
	),
);

const payment = {
	nextOfKinName: "Kin",
	nextOfKinPhone: "+353000",
	mandateContext: { ipAddress: "127.0.0.1" },
};

propTest(
	"payment: every failure keeps the proof, success (and its clear) only on accepted",
	property(result, async (r) => {
		const { api, calls } = inMemoryAcceptanceApi({ submitPayment: r });
		const store = recordingCookieStore({ proof: "proof" });
		const outcome = await submitInvitationPayment(
			{ api, cookies: store.cookies },
			payment,
		);
		applyRouteEffects(outcome.effects, store.cookies);

		expect(calls.length, "one Phoenix submission").toBe(1);
		const accepted = r.kind === "view" && r.view.state === "accepted";
		expect(outcome.type === "REDIRECT_TO_SUCCESS", "success iff accepted").toBe(
			accepted,
		);
		if (isRestartAnswer(r)) {
			expect(outcome, "restart is terminal").toMatchObject({
				type: "PAYMENT_FAILED",
				recoverable: false,
			});
		}
		switch (outcome.type) {
			case "PAYMENT_FAILED":
				expect(outcome.message.length > 0, "message").toBe(true);
				// A terminal failure's handle is dead but stays in the jar.
				expect(store.proof, "failure keeps proof").toBe("proof");
				break;
			case "SHOW":
				expect(
					r.kind === "view" && r.httpStatus < 400,
					"only a 2xx view redirects to the page",
				).toBe(true);
				expect(store.proof, "show keeps proof").toBe("proof");
				break;
			case "REDIRECT_TO_SUCCESS":
				expect(store.proof, "accepted clears proof").toBe(undefined);
				break;
		}
	}),
);

propTest(
	"verification stores a proof only when Phoenix issued one for awaitingDiscord",
	property(
		result,
		gen.constantFrom(undefined, "new-proof"),
		gen.constantFrom(undefined, "stale-proof"),
		result,
		async (r, issuedProof, existing, current) => {
			const { api, calls } = inMemoryAcceptanceApi({
				verify: { result: r, issuedProof },
				show: current,
			});
			const store = recordingCookieStore(
				existing === undefined ? {} : { proof: existing },
			);
			const outcome = await verifyInvitationCredentials(
				{ api, cookies: store.cookies },
				{ invitationId: "inv-1", email: "e@x.ie", dateOfBirth: "2000-01-01" },
			);
			applyRouteEffects(outcome.effects, store.cookies);

			expect(calls[0]?.proof, "forwards the stale proof").toBe(existing);
			const verified =
				r.kind === "view" &&
				r.view.state === "awaitingDiscord" &&
				issuedProof !== undefined;
			expect(outcome.type === "VERIFIED", "verified iff issued").toBe(verified);
			if (verified) {
				expect(store.proof, "stores issued").toBe(issuedProof);
				return;
			}
			// A refusal judges the credentials, not the held proof: only
			// Phoenix's read of that proof may clear it, and only when it says
			// the flow is accepted. A dead handle stays in the jar.
			const consulted = existing !== undefined && isRestartAnswer(r);
			expect(
				calls.map((call) => call.op),
				"reads the held proof only after a refusal",
			).toEqual(consulted ? ["verify", "show"] : ["verify"]);
			const accepted =
				consulted &&
				current.kind === "view" &&
				current.view.state === "accepted";
			expect(store.proof, "cleared only on Phoenix's accepted read").toBe(
				accepted ? undefined : existing,
			);
		},
	),
);

const pricing: PlanPricing = {
	proratedPrice: { amount: 1, currency: "EUR", precision: 2 },
	proratedMonthlyPrice: { amount: 1, currency: "EUR", precision: 2 },
	proratedAnnualPrice: { amount: 1, currency: "EUR", precision: 2 },
	monthlyFee: { amount: 1, currency: "EUR", precision: 2 },
	annualFee: { amount: 1, currency: "EUR", precision: 2 },
	monthlyBillingStart: "2027-01-01",
	annualBillingStart: "2027-01-07",
};

propTest(
	"pricing answers prices only for a pricing body and otherwise an HTTP error",
	property(
		gen.oneOf(
			result,
			gen.constantFrom<PricingApiResult>({ kind: "pricing", pricing }),
		),
		gen.bool(),
		async (r, hasProof) => {
			const { api } = inMemoryAcceptanceApi({ previewPricing: r });
			const store = recordingCookieStore(hasProof ? { proof: "proof" } : {});
			try {
				const answer = await readInvitationPricing(
					{ api, cookies: store.cookies },
					"CODE",
				);
				expect(
					hasProof && r.kind === "pricing",
					"prices only for pricing",
				).toBe(true);
				expect(answer, "pricing body").toEqual(pricing);
			} catch (thrown) {
				expect(isHttpError(thrown), "http error").toBe(true);
				if (isHttpError(thrown)) {
					expect(
						thrown.status >= 400 && thrown.status <= 599,
						"error status in range",
					).toBe(true);
				}
			}
			// Queries cannot write cookies.
			expect(store.effects, "query writes no cookie").toEqual([]);
		},
	),
);

propTest(
	"every status normalises to itself and has a presentation; unknown strings are refused",
	property(status, gen.string({ maxLength: 12 }), (s, raw) => {
		expect(normalizeAcceptanceStatus(s), "canonical").toBe(s);
		const step = presentAcceptanceStep(s).step;
		expect([1, 2, 3].includes(step), "step").toBe(true);
		// Payment states are step 3, Discord states step 2 (ADR-0019:
		// paymentReady is the one state that may price).
		if (s.startsWith("payment") || s === "accepted")
			expect(step, "payment step").toBe(3);
		if (s.startsWith("discord") || s === "awaitingDiscord")
			expect(step, "discord step").toBe(2);
		const known: readonly string[] = invitationAcceptanceStatuses;
		if (
			!known.includes(raw) &&
			raw !== "awaiting_oauth" &&
			raw !== "restart_verification"
		) {
			expect(normalizeAcceptanceStatus(raw), "unknown refused").toBe(undefined);
		}
	}),
);

propTest(
	"the page load never throws for a view Phoenix can send",
	property(view, async (r) => {
		const { api } = inMemoryAcceptanceApi({ show: r });
		const store = recordingCookieStore({ proof: "proof" });
		const outcome = await readInvitationPage({ api, cookies: store.cookies });
		expect(
			["SHOW", "REDIRECT_TO_SUCCESS", "RESTART_VERIFICATION"].includes(
				outcome.type,
			),
			"a view is never an error page",
		).toBe(true);
	}),
);
