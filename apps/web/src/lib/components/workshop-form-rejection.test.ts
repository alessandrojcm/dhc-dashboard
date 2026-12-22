import { describe, expect, it } from "vitest";
import {
	attributeWorkshopRejection,
	type WorkshopIssueRoot,
} from "./workshop-form-rejection.js";

const at = (field: string) => (message: string) => ({ message, path: [field] });

const issue: WorkshopIssueRoot = {
	title: at("title"),
	description: at("description"),
	location: at("location"),
	destination_text: at("destination_text"),
	destination_place_id: at("destination_place_id"),
	workshop_date: at("workshop_date"),
	workshop_end_date: at("workshop_end_date"),
	max_capacity: at("max_capacity"),
	refund_deadline_days: at("refund_deadline_days"),
	is_public: at("is_public"),
	price_member: at("price_member"),
	price_non_member: at("price_non_member"),
};

describe("attributeWorkshopRejection", () => {
	it("puts each refused field's messages on its form control", () => {
		expect(
			attributeWorkshopRejection(issue, { isPublic: true })([
				{ field: "destinationText", messages: ["is too long"] },
				{ field: "destinationPlaceId", messages: ["is unknown"] },
				{ field: "endDate", messages: ["must be after start date"] },
				{ field: "priceNonMember", messages: ["is invalid"] },
			]),
		).toEqual({
			issues: [
				{ message: "is too long", path: ["destination_text"] },
				{ message: "is unknown", path: ["destination_place_id"] },
				{ message: "must be after start date", path: ["workshop_end_date"] },
				{ message: "is invalid", path: ["price_non_member"] },
			],
			unattributed: false,
		});
	});

	it("leaves a field with no visible control for the form-level message", () => {
		const rejection = [
			{ field: "priceNonMember", messages: ["is invalid"] },
			{ field: "toString", messages: ["is invalid"] },
		];
		expect(
			attributeWorkshopRejection(issue, { isPublic: false })(rejection),
		).toEqual({ issues: [], unattributed: true });
	});
});
