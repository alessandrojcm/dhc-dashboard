import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import { REDACTED, redactPayload } from "./intake-link-redaction.js";

// Intake link tokens are URL-safe base64; long enough never to collide with
// the surrounding URL text.
const token = gen
	.stringOf(gen.constantFrom(..."ABCXYZabcxyz0189-_".split("")), {
		minLength: 12,
		maxLength: 16,
	})
	.map((s) => `T${s}`);

// Where an Intake path appears in what Sentry and PostHog record.
const before = gen.constantFrom(
	"",
	"https://dashboard.example/",
	"/api/",
	"GET /api/",
	"fetch ",
	"https://dashboard.example/login?next=/",
);
const after = gen.constantFrom(
	"",
	"/payment",
	"?session_id=cs_1",
	"#top",
	" 404",
	'"quoted"',
	"\n",
	"/payment?x=1",
);
const payloadKind = gen.constantFrom("string", "nested", "array", "key");

const build = (kind: string, text: string) =>
	kind === "string"
		? { url: text }
		: kind === "nested"
			? { request: { url: text, headers: { referer: text } } }
			: kind === "array"
				? { breadcrumbs: [{ message: text }, { data: { to: text } }] }
				: { tags: { [text]: "x" } };

propTest(
	"redactPayload replaces exactly the Intake link token, wherever the payload holds it",
	property(token, before, after, payloadKind, (t, pre, post, kind, cx) => {
		cx.collect(kind);
		// Every `after` starts at a delimiter, so the whole token, and only the
		// token, must become the marker.
		const redacted = redactPayload(
			build(kind, `${pre}beginners/intake/${t}${post}`),
		);
		expect(redacted).toEqual(
			build(kind, `${pre}beginners/intake/${REDACTED}${post}`),
		);
	}),
);

// A path carried inside another URL's query is percent-encoded, with either
// case of hex digit, and so is whatever follows the token there.
const separator = gen.constantFrom("/", "%2F", "%2f");
const encodedBefore = gen.constantFrom(
	"https://dashboard.example/login?next=",
	"/login?redirectTo=",
	"https://dashboard.example/login?next=%2F",
);
const encodedAfter = gen.constantFrom(
	"",
	"%2Fpayment",
	"%2fpayment",
	"%3Fsession_id%3Dcs_1",
	"&utm=x",
	'"quoted"',
	"\\",
);

propTest(
	"redactPayload replaces the token of a percent-encoded Intake path too",
	property(
		token,
		encodedBefore,
		separator,
		separator,
		encodedAfter,
		payloadKind,
		(t, pre, first, second, post, kind, cx) => {
			cx.collect(`${first} ${second}`);
			const path = (tok: string) =>
				`${pre}beginners${first}intake${second}${tok}${post}`;
			const redacted = redactPayload(build(kind, path(t)));
			expect(redacted).toEqual(build(kind, path(REDACTED)));
		},
	),
);
