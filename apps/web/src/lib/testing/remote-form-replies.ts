/**
 * Answers SvelteKit remote-form submissions in browser tests, so a page's
 * handling of a result can be exercised without a server. Requests for
 * anything but a remote function go to the real `fetch`.
 */
import { afterEach, beforeAll, beforeEach } from "vitest";
// @ts-expect-error SvelteKit does not export or type its client entry point.
import { start } from "../../../node_modules/@sveltejs/kit/src/runtime/client/client-entry.js";

/** What this app's remote forms answer with, as far as pages read it. */
type RemoteFormResult =
	| { ok: true }
	| { ok: false; error: string }
	| { success: string };

/**
 * SvelteKit reads remote results in devalue's format: a flat array whose
 * objects hold the index of each value. `r` says the handler refreshed its own
 * data, so no page load reruns.
 */
function encodeResult(result: RemoteFormResult): string {
	const entries = Object.entries(result);
	return JSON.stringify([
		{ _: 1, r: 3 },
		{ result: 2 },
		Object.fromEntries(entries.map(([key], index) => [key, index + 4])),
		true,
		...entries.map(([, value]) => value),
	]);
}

export function stubRemoteForms() {
	const realFetch = globalThis.fetch;
	const remote = {
		/** Number of submissions sent. */
		submissions: 0,
		/** What the next submissions' handler returns; await to hold it back. */
		reply: async (): Promise<RemoteFormResult> => ({ ok: true }),
	};

	// Remote results are decoded with the running app's decoders, and Vitest
	// starts no app. An `init` hook that never settles registers one and stops
	// there: no router, no hydration.
	beforeAll(() => {
		void start(
			{
				decoders: {},
				hooks: {
					init: () => new Promise(() => {}),
					handleError: ({ error }: { error: unknown }) => {
						console.error(error);
					},
				},
			},
			document.createElement("div"),
		);
	});
	beforeEach(() => {
		remote.submissions = 0;
		remote.reply = async () => ({ ok: true });
		globalThis.fetch = async (input, init) => {
			const url = input instanceof Request ? input.url : String(input);
			if (!url.includes("/remote/")) return realFetch(input, init);
			remote.submissions += 1;
			const result = await remote.reply();
			return Response.json({
				type: "result",
				data: encodeResult(result),
			});
		};
	});
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	return remote;
}
