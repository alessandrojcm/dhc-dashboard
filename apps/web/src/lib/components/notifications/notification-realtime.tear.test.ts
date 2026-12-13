/**
 * Tear sequence property for the notification realtime bridge (ALE-449).
 *
 * Drives the real `connectNotificationRealtime` actor through a generated
 * list of browser events — token answers (current and abandoned fetches),
 * socket error/close (alone and overlapping), retired sockets reviving, join
 * replies, notification signals, fake time and `destroy()` — with in-memory
 * Phoenix fakes like the unit test's, and checks after every step the rules
 * the moduledoc promises: at most one live socket, every socket built from
 * the newest token fetch, a backoff before every refetch, invalidation only
 * from the current socket, nothing at all after `destroy()` or a rejected
 * session, and recovery to a live socket otherwise.
 */
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect, vi } from "vitest";
import type { PhoenixPayload } from "phoenix";
import {
	connectNotificationRealtime,
	socketSessionUnauthorized,
	type RealtimeChannel,
	type RealtimePush,
	type RealtimeSocket,
	type SocketFactory,
} from "./notification-realtime.svelte";

type TokenAnswer = "ok" | "null" | "throw" | "unauthorized";
type Which = "current" | "old";
type Act =
	| { op: "token"; answer: TokenAnswer; oldest: boolean }
	| { op: "advance"; ms: number }
	| { op: "error"; which: Which }
	| { op: "close"; which: Which }
	| { op: "errorAndClose" }
	| { op: "revive" }
	| { op: "joinOk"; which: Which }
	| { op: "joinError" }
	| { op: "notify"; which: Which }
	| { op: "destroy" };

type TokenResult = string | null | typeof socketSessionUnauthorized;
type Fetch = {
	index: number;
	startedAt: number;
	resolve: (value: TokenResult) => void;
	reject: (error: Error) => void;
	settled: boolean;
};

type Callback = (payload: PhoenixPayload) => void;
type Receiver = { status: string; cb: Callback };

const TOKEN_TIMEOUT_MS = 10_000;

function push(receivers: Receiver[]): RealtimePush {
	const api: RealtimePush = {
		receive(status, cb) {
			receivers.push({ status, cb });
			return api;
		},
		send() {
			return api;
		},
	};
	return api;
}

class FakeChannel implements RealtimeChannel {
	readonly topic: string;
	joins: Receiver[][] = [];
	handlers: Callback[] = [];
	constructor(topic: string) {
		this.topic = topic;
	}
	join(): RealtimePush {
		const receivers: Receiver[] = [];
		this.joins.push(receivers);
		return push(receivers);
	}
	leave(): RealtimePush {
		return push([]);
	}
	on(_event: string, callback: Callback): string {
		this.handlers.push(callback);
		return "ref";
	}
	reply(status: string) {
		for (const r of this.joins.at(-1) ?? []) if (r.status === status) r.cb({});
	}
}

class FakeSocket implements RealtimeSocket {
	live = false;
	channels: FakeChannel[] = [];
	errorCbs: ((reason?: string) => void)[] = [];
	closeCbs: (() => void)[] = [];
	openCbs: (() => void)[] = [];
	readonly authToken: string;
	constructor(authToken: string) {
		this.authToken = authToken;
	}
	connect() {
		this.live = true;
	}
	disconnect() {
		this.live = false;
	}
	channel(topic: string) {
		const ch = new FakeChannel(topic);
		this.channels.push(ch);
		return ch;
	}
	onError(cb: (reason?: string) => void) {
		this.errorCbs.push(cb);
		return "e";
	}
	onClose(cb: () => void) {
		this.closeCbs.push(cb);
		return "c";
	}
	onOpen(cb: () => void) {
		this.openCbs.push(cb);
		return "o";
	}
}

const which = gen.constantFrom<Which>("current", "current", "old");
// Weighted so token answers and waits are common: most interesting rules need
// a second socket (a lost one replaced) before they can be broken.
const act = gen.frequency<Act>([
	[
		4,
		gen
			.tuple(
				gen.constantFrom<TokenAnswer>(
					"ok",
					"ok",
					"ok",
					"null",
					"throw",
					"unauthorized",
				),
				gen.bool(),
			)
			.map(([answer, oldest]): Act => ({ op: "token", answer, oldest })),
	],
	[
		3,
		gen
			.constantFrom(0, 999, 1_000, 2_000, 5_000, 9_999, 10_000, 30_000)
			.map((ms): Act => ({ op: "advance", ms })),
	],
	[2, which.map((w): Act => ({ op: "error", which: w }))],
	[1, which.map((w): Act => ({ op: "close", which: w }))],
	[
		2,
		gen.constantFrom<Act>(
			{ op: "errorAndClose" },
			{ op: "revive" },
			{ op: "joinError" },
			{ op: "destroy" },
		),
	],
	[2, which.map((w): Act => ({ op: "joinOk", which: w }))],
	[2, which.map((w): Act => ({ op: "notify", which: w }))],
]);

async function run(steps: Act[]) {
	vi.useFakeTimers();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	const fetches: Fetch[] = [];
	const sockets: FakeSocket[] = [];
	const staleSockets: string[] = [];
	let invalidations = 0;
	const getSocketToken = () =>
		new Promise<TokenResult>((resolve, reject) => {
			fetches.push({
				index: fetches.length,
				startedAt: Date.now(),
				resolve,
				reject,
				settled: false,
			});
		});
	const createSocket: SocketFactory = (_url, options) => {
		// The token must answer the newest fetch, and that fetch must not have
		// been abandoned by its timeout.
		const newest = fetches.at(-1);
		if (
			!newest ||
			options.authToken !== `t${newest.index}` ||
			Date.now() - newest.startedAt >= TOKEN_TIMEOUT_MS
		) {
			staleSockets.push(options.authToken);
		}
		const socket = new FakeSocket(options.authToken);
		sockets.push(socket);
		return socket;
	};
	const handle = connectNotificationRealtime({
		socketUrl: "ws://test/socket",
		getSocketToken,
		invalidate: () => {
			invalidations += 1;
		},
		createSocket,
	});
	const current = () => {
		const last = sockets.at(-1);
		return last?.live ? last : undefined;
	};
	const old = () => (sockets.length > 1 ? sockets.at(-2) : undefined);
	const pick = (w: Which) => (w === "current" ? current() : old());

	let ended: "destroyed" | "unauthorized" | null = null;
	let frozen = { sockets: 0, fetches: 0, invalidations: 0 };
	const freeze = () => {
		frozen = {
			sockets: sockets.length,
			fetches: fetches.length,
			invalidations,
		};
	};

	try {
		await vi.advanceTimersByTimeAsync(0);
		for (const [i, step] of steps.entries()) {
			const before = invalidations;
			let mayInvalidate = false;
			switch (step.op) {
				case "token": {
					const open = fetches.filter((f) => !f.settled);
					const next = step.oldest ? open.at(0) : open.at(-1);
					if (!next) break;
					next.settled = true;
					const live =
						next.index === fetches.length - 1 &&
						Date.now() - next.startedAt < TOKEN_TIMEOUT_MS;
					if (step.answer === "ok") next.resolve(`t${next.index}`);
					else if (step.answer === "null") next.resolve(null);
					else if (step.answer === "throw") next.reject(new Error("net"));
					else {
						next.resolve(socketSessionUnauthorized);
						if (live && !ended) ended = "unauthorized";
					}
					break;
				}
				case "advance":
					await vi.advanceTimersByTimeAsync(step.ms);
					break;
				case "error":
					for (const cb of pick(step.which)?.errorCbs ?? []) cb("boom");
					break;
				case "close":
					for (const cb of pick(step.which)?.closeCbs ?? []) cb();
					break;
				case "errorAndClose": {
					const s = current();
					for (const cb of s?.errorCbs ?? []) cb("boom");
					for (const cb of s?.closeCbs ?? []) cb();
					break;
				}
				case "revive": {
					// Phoenix's heartbeat/pageshow paths reconnect a retired socket.
					const s = sockets.findLast((x) => !x.live);
					if (!s) break;
					s.live = true;
					for (const cb of s.openCbs) cb();
					break;
				}
				case "joinOk": {
					const s = pick(step.which);
					mayInvalidate = step.which === "current" && s !== undefined;
					s?.channels.at(-1)?.reply("ok");
					break;
				}
				case "joinError":
					current()?.channels.at(-1)?.reply("error");
					break;
				case "notify": {
					const s = pick(step.which);
					mayInvalidate = step.which === "current" && s !== undefined;
					for (const h of s?.channels.at(-1)?.handlers ?? []) h({});
					break;
				}
				case "destroy":
					handle.destroy();
					if (!ended) ended = "destroyed";
					break;
			}
			// The step that ended the bridge may still settle; freeze after it.
			if (ended && frozen.fetches === 0) {
				await vi.advanceTimersByTimeAsync(0);
				freeze();
			}
			await vi.advanceTimersByTimeAsync(0);
			const at = `step ${i} ${JSON.stringify(step)}`;

			expect(
				sockets.filter((s) => s.live).length,
				`one live socket (${at})`,
			).toBeLessThanOrEqual(1);
			expect(staleSockets, `socket from the newest token (${at})`).toEqual([]);
			for (let f = 1; f < fetches.length; f += 1) {
				expect(
					fetches[f].startedAt - fetches[f - 1].startedAt,
					`backoff before refetch (${at})`,
				).toBeGreaterThanOrEqual(1_000);
			}
			if (!mayInvalidate || ended) {
				expect(invalidations, `no stray invalidation (${at})`).toEqual(before);
			}
			if (ended) {
				expect(sockets.length, `no socket once ended (${at})`).toEqual(
					frozen.sockets,
				);
				expect(fetches.length, `no fetch once ended (${at})`).toEqual(
					frozen.fetches,
				);
				expect(vi.getTimerCount(), `no timer once ended (${at})`).toEqual(0);
				expect(
					sockets.filter((s) => s.live).length,
					`no live socket once ended (${at})`,
				).toEqual(0);
			}
		}

		// Liveness: unless ended, answering every token and waiting always gets
		// a live socket back.
		if (!ended) {
			for (let round = 0; round < 10 && !current(); round += 1) {
				for (const f of fetches.filter((x) => !x.settled)) {
					f.settled = true;
					f.resolve(`t${f.index}`);
				}
				await vi.advanceTimersByTimeAsync(31_000);
			}
			expect(current(), "recovers a live socket").toBeDefined();
		}
	} finally {
		handle.destroy();
		vi.useRealTimers();
		vi.restoreAllMocks();
	}
}

propTest(
	"the realtime bridge keeps one fresh socket, backs off, and goes quiet once ended",
	{ maxRuns: 1000, timeout: 60_000 },
	property(gen.array(act, { minLength: 1, maxLength: 20 }), async (steps) => {
		await run(steps);
	}),
);
