import { getClient } from "@dhc/api-client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { load } from "./+page.server.js";

const originalConfig = getClient().getConfig();
const answers = new Map<string, () => Response>();
const requested: string[] = [];
let release = Promise.withResolvers<void>();

beforeAll(() =>
	getClient().setConfig({
		retry: 0,
		kyOptions: {
			fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
				const { pathname } = new URL(new Request(input, init).url);
				requested.push(pathname);
				await release.promise;
				const answer = answers.get(pathname);
				if (!answer) throw new Error(`unexpected request ${pathname}`);
				return answer();
			},
		},
	}),
);
afterAll(() => getClient().setConfig(originalConfig));
beforeEach(() => {
	requested.length = 0;
	release = Promise.withResolvers();
	answers.set("/api/waitlist/status", () =>
		Response.json({ data: { isOpen: true } }),
	);
	answers.set("/api/options", () =>
		Response.json({ data: { genders: ["woman"], weapons: [] } }),
	);
});

// SAFETY: this load reads nothing from its event.
const run = () => load({} as Parameters<typeof load>[0]);

it("asks for the status and the options at the same time", async () => {
	const loaded = run();
	await vi.waitFor(() => expect(requested).toHaveLength(2));
	release.resolve();
	expect(await loaded).toEqual({ genders: ["woman"] });
});

it("says the waitlist is closed even when the options also fail", async () => {
	answers.set("/api/waitlist/status", () =>
		Response.json({ data: { isOpen: false } }),
	);
	answers.set("/api/options", () =>
		Response.json({ errors: { detail: "down" } }, { status: 503 }),
	);
	release.resolve();
	await expect(run()).rejects.toMatchObject({ status: 401 });
});
