import type { CaptureResult, PostHogConfig } from "posthog-js";
import { describe, expect, it, vi } from "vitest";
import { startDeferredTelemetry } from "#lib/telemetry/deferred.js";

const token = "q2FvZ0xk3W_example-token";
const person = { id: "principal-1", email: "ada@example.com" };

function harness() {
	const calls: string[] = [];
	const replay = { name: "Replay" };
	const posthogLink = { name: "posthog-js" };
	const posthog = {
		init: vi.fn((_key: string, _options?: Partial<PostHogConfig>) => {
			calls.push("init");
			// SAFETY: the code under test ignores what `init` returns.
			return undefined as never;
		}),
		identify: vi.fn(() => void calls.push("identify")),
		// SAFETY: only passed on to `addIntegration`, which is a fake here.
		sentryIntegration: vi.fn(() => posthogLink as never),
	};
	return {
		calls,
		replay,
		posthogLink,
		posthog,
		deps: {
			url: "https://app.example.com/dashboard",
			person: () => person,
			loadReplay: vi.fn(async () => ({ replayIntegration: () => replay })),
			loadPosthog: vi.fn(async () => posthog),
			addIntegration: vi.fn(),
			captureException: vi.fn(),
		},
	};
}

describe("startDeferredTelemetry", () => {
	it("adds Replay and the PostHog link to the running Sentry client", async () => {
		const { deps, replay, posthogLink } = harness();
		await startDeferredTelemetry(deps);
		expect(deps.addIntegration).toHaveBeenCalledWith(replay);
		expect(deps.addIntegration).toHaveBeenCalledWith(posthogLink);
	});

	it("identifies the person only once PostHog is initialised", async () => {
		const { deps, calls, posthog } = harness();
		await startDeferredTelemetry(deps);
		expect(calls).toEqual(["init", "identify"]);
		expect(posthog.identify).toHaveBeenCalledWith("principal-1", {
			email: "ada@example.com",
		});
	});

	it("identifies nobody on a signed-out page", async () => {
		const { deps, posthog } = harness();
		await startDeferredTelemetry({ ...deps, person: () => undefined });
		expect(posthog.init).toHaveBeenCalledOnce();
		expect(posthog.identify).not.toHaveBeenCalled();
	});

	it("redacts Intake links from every PostHog event", async () => {
		const { deps, posthog } = harness();
		await startDeferredTelemetry(deps);
		const options = posthog.init.mock.calls[0]?.[1];
		const [beforeSend] = [options?.before_send].flat();
		if (!beforeSend) throw new Error("no before_send");
		const event: CaptureResult = {
			uuid: "event-1",
			event: "$pageview",
			properties: {
				$current_url: `https://app.example.com/beginners/intake/${token}`,
			},
		};
		const sent = beforeSend(event);
		expect(sent?.event).toBe("$pageview");
		expect(JSON.stringify(sent)).not.toContain(token);
	});

	it("never records an Intake link page", async () => {
		const { deps, posthog } = harness();
		await startDeferredTelemetry({
			...deps,
			url: `https://app.example.com/beginners/intake/${token}`,
		});
		expect(deps.loadReplay).not.toHaveBeenCalled();
		expect(posthog.init).toHaveBeenCalledOnce();
	});

	it("reports a chunk that fails to load without stopping the other", async () => {
		const { deps, posthog } = harness();
		const failure = new TypeError(
			"Failed to fetch dynamically imported module",
		);
		await startDeferredTelemetry({
			...deps,
			loadReplay: async () => {
				throw failure;
			},
		});
		expect(deps.captureException).toHaveBeenCalledWith(failure);
		expect(posthog.identify).toHaveBeenCalledOnce();
	});
});
