/**
 * Tear sequence property for the Web Push toggle workflow (ALE-299).
 *
 * Replays what `WebPushToggle.svelte` does — load the status, flip the switch
 * from `on`/`off`, "Turn off on this device" from a subscribed error — over a
 * stateful fake browser (one PushManager subscription, created under a VAPID
 * key) and a fake Phoenix (a set of registered endpoints), with every call
 * able to fail, interleaved with the outside world: the browser dropping its
 * subscription, Phoenix deleting a row after a 404/410, the VAPID key
 * rotating. After every step it checks that the status the workflow reports
 * agrees with the two fakes, as the module promises: only a confirmed row is
 * `on`, `off`/`denied` mean this browser holds no subscription, an error that
 * says `subscribed: false` means none is left, and only the toggle's enable
 * ever calls `subscribe` (the one prompting call).
 */
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import type { PushEnvironment } from "./availability";
import {
	determinePushStatus,
	disablePush,
	enablePush,
	forgetPushSubscription,
	type BrowserSubscription,
	type PushBrowser,
	type PushServer,
	type PushStatus,
} from "./workflow";

// Two VAPID public keys (unpadded base64url) and their bytes.
const KEYS = { a: "AQID", b: "BAUG" } as const;
const BYTES = { a: [1, 2, 3], b: [4, 5, 6] } as const;
type KeyName = keyof typeof KEYS;

type Outcome = "ok" | "false" | "throw";
type Faults = {
	config: "ok" | "null";
	getSubscription: "ok" | "throw";
	subscribe: "ok" | "denied" | "throw";
	register: Outcome;
	unregister: Outcome;
	unsubscribe: Outcome;
};
type Act =
	| { op: "load"; faults: Faults }
	| { op: "toggle"; faults: Faults }
	| { op: "turnOffFromError"; faults: Faults }
	| { op: "browserDropsSubscription" }
	| { op: "serverDropsRow" }
	| { op: "rotateKey" };

const outcome = gen.frequency<Outcome>([
	[4, gen.constant("ok")],
	[1, gen.constant("false")],
	[1, gen.constant("throw")],
]);
const faults = gen.record({
	config: gen.frequency<Faults["config"]>([
		[5, gen.constant("ok")],
		[1, gen.constant("null")],
	]),
	getSubscription: gen.frequency<Faults["getSubscription"]>([
		[5, gen.constant("ok")],
		[1, gen.constant("throw")],
	]),
	subscribe: gen.frequency<Faults["subscribe"]>([
		[4, gen.constant("ok")],
		[1, gen.constant("denied")],
		[1, gen.constant("throw")],
	]),
	register: outcome,
	unregister: outcome,
	unsubscribe: outcome,
});
const act = gen.frequency<Act>([
	[3, faults.map((f): Act => ({ op: "load", faults: f }))],
	[4, faults.map((f): Act => ({ op: "toggle", faults: f }))],
	[2, faults.map((f): Act => ({ op: "turnOffFromError", faults: f }))],
	[
		1,
		gen.constantFrom<Act>(
			{ op: "browserDropsSubscription" },
			{ op: "serverDropsRow" },
			{ op: "rotateKey" },
		),
	],
]);

type World = {
	/** The browser's one subscription, by endpoint and the key it was made with. */
	sub: { endpoint: string; key: KeyName } | null;
	rows: Set<string>;
	serverKey: KeyName;
	created: number;
	faults: Faults;
	subscribeCalls: number;
	/** Older WebKit does not report the subscription's key. */
	reportsKey: boolean;
};

const environment = (serverEnabled: boolean): PushEnvironment => ({
	serverEnabled,
	hasServiceWorker: true,
	hasPushManager: true,
	hasNotification: true,
	permission: "default",
	isIOS: false,
	isStandalone: false,
});

function settle<T>(o: Outcome, value: T, failed: T): Promise<T> {
	if (o === "throw") return Promise.reject(new Error("network"));
	return Promise.resolve(o === "ok" ? value : failed);
}

function subscriptionOf(world: World): BrowserSubscription | null {
	const current = world.sub;
	if (!current) return null;
	return {
		endpoint: current.endpoint,
		applicationServerKey: world.reportsKey
			? Uint8Array.from(BYTES[current.key])
			: null,
		toJSON: () => ({ endpoint: current.endpoint }),
		unsubscribe: () => {
			const o = world.faults.unsubscribe;
			// Unsubscribing an already-gone subscription resolves true.
			if (o === "ok" && world.sub?.endpoint === current.endpoint) {
				world.sub = null;
			}
			return settle(o, true, false);
		},
	};
}

function browserOf(world: World): PushBrowser {
	return {
		getSubscription: () =>
			world.faults.getSubscription === "throw"
				? Promise.reject(new Error("lookup"))
				: Promise.resolve(subscriptionOf(world)),
		subscribe: (key) => {
			world.subscribeCalls += 1;
			if (world.faults.subscribe === "denied") {
				return Promise.reject(new DOMException("no", "NotAllowedError"));
			}
			if (world.faults.subscribe === "throw") {
				return Promise.reject(new Error("push service"));
			}
			const name: KeyName = key[0] === BYTES.a[0] ? "a" : "b";
			if (world.sub && world.sub.key !== name) {
				// Browsers refuse a new key while a subscription exists.
				return Promise.reject(new DOMException("key", "InvalidStateError"));
			}
			if (!world.sub) {
				world.created += 1;
				world.sub = { endpoint: `https://push/${world.created}`, key: name };
			}
			const made = subscriptionOf(world);
			return made
				? Promise.resolve(made)
				: Promise.reject(new Error("unreachable"));
		},
	};
}

function serverOf(world: World): PushServer {
	return {
		config: () =>
			Promise.resolve(
				world.faults.config === "null"
					? null
					: { enabled: true, vapidPublicKey: KEYS[world.serverKey] },
			),
		register: (subscription) => {
			if (world.faults.register === "ok") world.rows.add(subscription.endpoint);
			return settle(world.faults.register, true, false);
		},
		unregister: (endpoint) => {
			if (world.faults.unregister === "ok") world.rows.delete(endpoint);
			return settle(world.faults.unregister, true, false);
		},
	};
}

const noFaults: Faults = {
	config: "ok",
	getSubscription: "ok",
	subscribe: "ok",
	register: "ok",
	unregister: "ok",
	unsubscribe: "ok",
};

async function run(reportsKey: boolean, steps: Act[]) {
	const world: World = {
		sub: null,
		rows: new Set(),
		serverKey: "a",
		created: 0,
		faults: noFaults,
		subscribeCalls: 0,
		reportsKey,
	};
	const browser = browserOf(world);
	const server = serverOf(world);
	const load = () =>
		determinePushStatus({ browser, server, environment, userAgent: "UA" });
	let status: PushStatus = await load();

	for (const [i, step] of steps.entries()) {
		const at = `step ${i} ${JSON.stringify(step)}`;
		const subscribesBefore = world.subscribeCalls;
		let enabling = false;
		let produced = true;
		switch (step.op) {
			case "load":
				world.faults = step.faults;
				status = await load();
				break;
			case "toggle":
				world.faults = step.faults;
				if (status.kind === "off") {
					enabling = true;
					status = await enablePush({
						browser,
						server,
						vapidPublicKey: status.vapidPublicKey,
						userAgent: "UA",
					});
				} else if (status.kind === "on") {
					status = await disablePush({
						browser,
						server,
						vapidPublicKey: status.vapidPublicKey,
					});
				} else produced = false;
				break;
			case "turnOffFromError":
				world.faults = step.faults;
				if (status.kind === "error" && status.subscribed) {
					await forgetPushSubscription({ browser, server });
					status = await load();
				} else produced = false;
				break;
			case "browserDropsSubscription":
				world.sub = null;
				continue;
			case "serverDropsRow":
				if (world.sub) world.rows.delete(world.sub.endpoint);
				continue;
			case "rotateKey":
				world.serverKey = world.serverKey === "a" ? "b" : "a";
				continue;
		}

		if (!produced) continue;
		if (!enabling) {
			expect(
				world.subscribeCalls,
				`subscribe only from the toggle (${at})`,
			).toEqual(subscribesBefore);
		}
		if (status.kind === "on") {
			expect(world.sub, `on means subscribed (${at})`).not.toBeNull();
			expect(
				world.sub && world.rows.has(world.sub.endpoint),
				`on means a confirmed row (${at})`,
			).toBe(true);
			// The key the status names (a page loaded before a rotation keeps
			// the old one until it reloads).
			const named = status.vapidPublicKey === KEYS.a ? "a" : "b";
			if (world.sub && world.reportsKey) {
				expect(world.sub.key, `on under the named key (${at})`).toEqual(named);
			}
		}
		// `off`/`denied` mean this browser holds no subscription: a failed
		// lookup or a failed drop of a rotated-key subscription is an error.
		if (status.kind === "off" || status.kind === "denied") {
			expect(
				world.sub,
				`${status.kind} means no subscription (${at})`,
			).toBeNull();
		}
		// An error that says `subscribed: false` (including a failed config
		// read, and a failed enable rollback) means none is left, so hiding
		// "Turn off on this device" is honest.
		if (status.kind === "error" && !status.subscribed) {
			expect(world.sub, `error subscribed:false is honest (${at})`).toBeNull();
		}
	}
}

propTest(
	"the Web Push status always agrees with the browser and Phoenix",
	{ maxRuns: 1000 },
	property(
		gen.bool(),
		gen.array(act, { minLength: 1, maxLength: 10 }),
		async (reportsKey, steps) => {
			await run(reportsKey, steps);
		},
	),
);
