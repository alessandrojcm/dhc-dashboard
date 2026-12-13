import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import { checkRefundEligibility } from "./refund-eligibility.js";

const HOUR = 3_600_000;

propTest(
	"a longer refund window never makes a registration eligible, and an eligible one has days left",
	property(
		gen.int({ min: -24 * 40, max: 24 * 40 }),
		gen.int({ min: 0, max: 30 }),
		gen.int({ min: 0, max: 5 }),
		(hoursAway, refundDays, extra) => {
			const start = new Date(Date.now() + hoursAway * HOUR).toISOString();
			const shorter = checkRefundEligibility(
				start,
				refundDays,
				"published",
				"confirmed",
			);
			const longer = checkRefundEligibility(
				start,
				refundDays + extra,
				"published",
				"confirmed",
			);
			if (longer.isEligible) expect(shorter.isEligible).toBe(true);
			if (shorter.isEligible)
				expect(shorter.daysUntilDeadline ?? -1).toBeGreaterThanOrEqual(0);
			if (hoursAway < 0) expect(shorter.isEligible).toBe(false);
		},
	),
);
