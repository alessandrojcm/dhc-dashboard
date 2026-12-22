/**
 * Replay as the app runs it: added to a live Sentry client after start-up,
 * taking its sample rates from `Sentry.init`.
 */
import * as Sentry from "@sentry/sveltekit";
import { afterAll, expect, test, vi } from "vitest";
import { startDeferredTelemetry } from "./deferred.js";

type SentryEnvelope = Parameters<
	ReturnType<typeof Sentry.makeFetchTransport>["send"]
>[0];

const sent: string[] = [];

afterAll(async () => {
	await Sentry.close();
});

test("an error after Replay arrives is sent with its replay", async () => {
	Sentry.init({
		dsn: "https://public@example.invalid/1",
		replaysSessionSampleRate: 0,
		replaysOnErrorSampleRate: 1,
		transport: () => ({
			send: async (envelope: SentryEnvelope) => {
				sent.push(JSON.stringify(envelope));
				return { statusCode: 200 };
			},
			flush: async () => true,
		}),
	});
	expect(Sentry.getReplay()).toBeUndefined();

	await startDeferredTelemetry({
		url: "https://app.example.com/dashboard",
		person: () => undefined,
		loadPosthog: async () => {
			throw new Error("PostHog is not under test");
		},
		captureException: () => {},
	});
	expect(Sentry.getReplay()).toBeDefined();

	Sentry.captureException(new Error("after hydration"));

	await vi.waitFor(
		() => {
			expect(sent.join()).toContain('"type":"event"');
			expect(sent.join()).toContain('"type":"replay_event"');
		},
		{ timeout: 10_000 },
	);
}, 15_000);
