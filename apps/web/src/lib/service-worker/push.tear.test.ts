/**
 * Tear properties for the service worker's push decisions (ALE-299): a push
 * payload, whatever its text, never makes a notification click open another
 * origin, and parsing never throws.
 */
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	DEFAULT_URL,
	parsePushPayload,
	resolveClickTarget,
	sameOriginPath,
	type ClickTarget,
	type FocusableClient,
} from "./push.js";

const ORIGIN = "https://dash.example";

// Characters that change how WHATWG URL parsing reads a path: slashes and
// backslashes, the tab/newline/CR it strips, scheme and authority marks,
// percent escapes and plain text.
const urlText = gen.stringOf(
	gen.constantFrom(
		"/",
		"/",
		"\\",
		"\t",
		"\n",
		"\r",
		" ",
		":",
		"@",
		".",
		"%",
		"2",
		"f",
		"e",
		"?",
		"#",
		"h",
	),
	{ maxLength: 8 },
);

const anyPayload = gen.oneOf(
	urlText.map((url) => JSON.stringify({ body: "x", url })),
	urlText.map((url) => JSON.stringify({ title: url, body: url, tag: url })),
	urlText,
	gen.constant("null"),
	gen.constant(""),
);

function clickTarget<C extends FocusableClient>(
	clients: C[],
	path: string,
): ClickTarget<C> {
	return resolveClickTarget(clients, ORIGIN, path);
}

propTest(
	"a push payload's click always lands on our origin",
	{ maxRuns: 2000 },
	property(anyPayload, (text) => {
		const display = parsePushPayload(text);
		const target = clickTarget([], display.url);
		expect(new URL(target.url).origin).toBe(ORIGIN);
	}),
);

propTest(
	"the notificationclick path (sameOriginPath, then resolveClickTarget) stays on our origin",
	{ maxRuns: 2000 },
	property(urlText, (url) => {
		const target = clickTarget(
			[{ url: `${ORIGIN}/dashboard`, focus: true }],
			sameOriginPath(url),
		);
		expect(target.action).toBe("focus");
		expect(new URL(target.url).origin).toBe(ORIGIN);
	}),
);

propTest(
	"resolveClickTarget never throws and stays on our origin, whatever the path",
	{ maxRuns: 2000 },
	property(urlText, (path) => {
		const target = clickTarget([], path);
		expect(new URL(target.url).origin).toBe(ORIGIN);
	}),
);

propTest(
	"sameOriginPath only keeps paths that resolve on our origin",
	property(urlText, (url) => {
		const kept = sameOriginPath(url);
		expect(new URL(kept, ORIGIN).origin).toBe(ORIGIN);
		if (kept !== url) expect(kept).toBe(DEFAULT_URL);
	}),
);
