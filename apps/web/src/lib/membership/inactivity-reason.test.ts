import { describe, expect, it } from "vitest";
import {
	INACTIVITY_REASONS,
	inactiveStatusLabel,
	inactivityReasonDescription,
	inactivityReasonLabel,
} from "./inactivity-reason.js";

describe("inactivity reason wording", () => {
	it("never calls an inactive Member lapsed", () => {
		for (const reason of INACTIVITY_REASONS) {
			expect(inactivityReasonLabel(reason)).not.toMatch(/lapsed/i);
			expect(inactivityReasonDescription(reason)).not.toMatch(/lapsed/i);
		}
	});

	it("names the reason in a single status pill when Phoenix sends one", () => {
		expect(inactiveStatusLabel("payment_failed")).toBe(
			"inactive · payment failed",
		);
		expect(inactiveStatusLabel(null)).toBe("inactive");
	});
});
