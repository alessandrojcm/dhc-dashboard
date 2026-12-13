/**
 * Tear properties for Web Push availability (ALE-299): the VAPID key decoder
 * round-trips every byte string, and "available" is offered exactly when
 * every environment fact allows it, never with a denied permission.
 */
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	decidePushAvailability,
	urlBase64ToUint8Array,
	type PushEnvironment,
} from "./availability.js";

const toBase64Url = (bytes: number[]) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

propTest(
	"urlBase64ToUint8Array decodes unpadded base64url of any bytes",
	property(
		gen.array(gen.int({ min: 0, max: 255 }), { maxLength: 70 }),
		(bytes) => {
			expect(Array.from(urlBase64ToUint8Array(toBase64Url(bytes)))).toEqual(
				bytes,
			);
		},
	),
);

const environment = gen.record({
	serverEnabled: gen.bool(),
	hasServiceWorker: gen.bool(),
	hasPushManager: gen.bool(),
	hasNotification: gen.bool(),
	permission: gen.constantFrom<PushEnvironment["permission"]>(
		"default",
		"granted",
		"denied",
		null,
	),
	isIOS: gen.bool(),
	isStandalone: gen.bool(),
});

propTest(
	"push is available exactly when every fact allows it",
	property(environment, (env) => {
		const decision = decidePushAvailability(env);
		const allowed =
			env.serverEnabled &&
			(!env.isIOS || env.isStandalone) &&
			env.hasServiceWorker &&
			env.hasPushManager &&
			env.hasNotification &&
			env.permission !== "denied";
		expect(decision.kind === "available").toBe(allowed);
		if (decision.kind === "available") {
			expect(decision.permission).toBe(
				env.permission === "granted" ? "granted" : "default",
			);
		}
		if (decision.kind === "denied") expect(env.permission).toBe("denied");
	}),
);
