/**
 * The telemetry a page can hydrate without: Sentry Session Replay and PostHog.
 * Together they outweigh the rest of the base bundle, so `hooks.client.ts`
 * starts only Sentry's error, tracing and log capture, and the root layout
 * loads these once it has mounted.
 *
 * Replay takes its sample rates from `Sentry.init`: an integration added later
 * reads them from the client. An error thrown before Replay arrives is still
 * reported, just without a replay.
 */
import * as Sentry from "@sentry/sveltekit";
import type { PostHog } from "posthog-js";
import {
	redactIntakeLinks,
	redactPayload,
} from "#lib/intake-link-redaction.js";

type Integration = Parameters<typeof Sentry.addIntegration>[0];

export type TelemetryPerson = { id: string; email: string };

export interface DeferredTelemetry {
	/** The page being loaded; Replay never records an Intake link page. */
	url: string;
	/** The signed-in person, read once PostHog is ready to identify them. */
	person: () => TelemetryPerson | undefined;
	loadReplay?: () => Promise<{ replayIntegration: () => Integration }>;
	loadPosthog?: () => Promise<
		Pick<PostHog, "init" | "identify" | "sentryIntegration">
	>;
	addIntegration?: (integration: Integration) => void;
	captureException?: (cause: unknown) => void;
}

// The `SSR` branches keep both SDKs out of the server bundle, where nothing
// calls this and Sentry's Worker build does not export Replay at all.
const importReplay = () =>
	import.meta.env.SSR ? browserOnly() : import("./replay.js");
const importPosthog = async () =>
	import.meta.env.SSR ? browserOnly() : (await import("posthog-js")).default;

function browserOnly(): Promise<never> {
	return Promise.reject(new Error("Deferred telemetry is browser-only"));
}

export async function startDeferredTelemetry({
	url,
	person,
	loadReplay = importReplay,
	loadPosthog = importPosthog,
	addIntegration = Sentry.addIntegration,
	captureException = Sentry.captureException,
}: DeferredTelemetry): Promise<void> {
	async function startReplay() {
		// ALE-381: recordings carry the page URL in compressed segments that
		// `beforeSend` never sees, so the token could not be redacted there.
		if (redactIntakeLinks(url) !== url) return;
		const { replayIntegration } = await loadReplay();
		addIntegration(replayIntegration());
	}

	async function startPosthog() {
		const posthog = await loadPosthog();
		posthog.init("phc_8UeWfJf2mUh6QRm4BGgj38bMOJLGmdHmdGR280hMLPL", {
			api_host: "https://us.i.posthog.com",
			person_profiles: "identified_only",
			capture_pageview: true,
			capture_pageleave: true,
			// ALE-381: Intake link tokens never reach analytics.
			before_send: (event) => (event ? redactPayload(event) : event),
		});
		// Links Sentry events to the PostHog person, and exceptions back.
		addIntegration(
			posthog.sentryIntegration({
				organization: "dublin-hema-club",
				projectId: 4509135536783440,
				severityAllowList: ["error", "info"],
			}),
		);
		const identified = person();
		if (identified) {
			posthog.identify(identified.id, { email: identified.email });
		}
	}

	// Independent: a chunk that fails to load must not stop the other.
	await Promise.all(
		[startReplay(), startPosthog()].map((started) =>
			started.catch(captureException),
		),
	);
}
