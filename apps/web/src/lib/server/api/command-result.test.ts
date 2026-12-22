import { describe, expect, it } from "vitest";
import {
	attributeToControls,
	commandResult,
} from "#lib/server/api/command-result.js";

const attribute = attributeToControls(
	new Map([["value", "insuranceFormLink"]]),
);

describe("commandResult with attributeToControls", () => {
	it("answers an ordinary refusal as data instead of throwing", async () => {
		const refused = Promise.resolve({
			error: { errors: { detail: "Settings are locked" } },
		});
		expect(await commandResult(refused, "Fallback", attribute)).toEqual({
			ok: false,
			error: "Settings are locked",
		});
	});

	it("falls back when the failure carries no problem body", async () => {
		const failed = Promise.resolve({ error: new TypeError("fetch failed") });
		expect(await commandResult(failed, "Try again later.", attribute)).toEqual({
			ok: false,
			error: "Try again later.",
		});
	});

	it("puts Phoenix's field message on the control that holds it", async () => {
		const refused = Promise.resolve({
			error: { errors: { detail: "Invalid", fields: { value: ["is bad"] } } },
		});
		await expect(
			commandResult(refused, "Fallback", attribute),
		).rejects.toMatchObject({
			issues: [{ message: "is bad", path: ["insuranceFormLink"] }],
		});
	});
});
