import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	type CookieWriter,
	forwardTrustedResponseCookies,
} from "./trusted-cookie-forwarding.js";

// RFC 6265 cookie-octets only (no comma, quote, semicolon or backslash).
const value = gen.stringOf(
	gen.constantFrom(..."aZ09-_.~!#$%&'()*+/:<=>?@[]^`{|}".split("")),
	{ maxLength: 12 },
);
const name = gen.constantFrom("_dhc_session", "sid", "a.b", "x-y");
const attributes = gen.array(
	gen.constantFrom(
		"HttpOnly",
		"Secure",
		"SameSite=Lax",
		"Max-Age=0",
		"Expires=Wed, 21 Oct 2026 07:28:00 GMT",
		"Domain=.example.ie",
	),
	{ maxLength: 4 },
);
const cookie = gen.tuple(name, value, attributes);

const recorder = () => {
	const set: [string, string, { path: string; expires?: Date }][] = [];
	const writer: CookieWriter = {
		set: (n, v, options) => {
			set.push([
				n,
				v,
				{ path: options?.path ?? "", expires: options?.expires },
			]);
		},
	};
	return { set, writer };
};

propTest(
	"every well-formed Set-Cookie is forwarded once with its value and path, separate or combined",
	property(
		gen.array(cookie, { minLength: 1, maxLength: 4 }),
		gen.bool(),
		(cookies, combined) => {
			const lines = cookies.map(([n, v, attrs]) =>
				[`${n}=${v}`, "Path=/", ...attrs].join("; "),
			);
			const headers = new Headers();
			if (combined) {
				// The fallback path: one comma-joined header and no getSetCookie.
				headers.set("set-cookie", lines.join(", "));
				headers.getSetCookie = () => [];
			} else for (const line of lines) headers.append("set-cookie", line);
			const { set, writer } = recorder();
			const names = forwardTrustedResponseCookies(writer, headers);
			expect(names).toEqual(cookies.map(([n]) => n));
			expect(set.map(([n, v, o]) => [n, v, o.path])).toEqual(
				cookies.map(([n, v]) => [n, v, "/"]),
			);
			cookies.forEach(([, , attrs], i) => {
				if (attrs.some((a) => a.startsWith("Expires")))
					expect(set[i]![2].expires?.toISOString()).toBe(
						"2026-10-21T07:28:00.000Z",
					);
			});
		},
	),
);
