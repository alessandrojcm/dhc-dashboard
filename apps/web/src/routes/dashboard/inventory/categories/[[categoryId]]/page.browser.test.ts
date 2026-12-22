import "../../../../../app.css";
import {
	getClient,
	type InventoryCategory,
	type InventoryPropertyDefinition,
} from "@dhc/api-client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { setPageParams } from "#lib/testing/page-params.js";
import { stubRemoteForms } from "#lib/testing/remote-form-replies.js";
import { renderWithQueryClient } from "#lib/testing/render-with-query-client.js";
import Categories from "./+page.svelte";

const remote = stubRemoteForms();
const category: InventoryCategory = {
	id: "33333333-3333-4333-8333-333333333333",
	name: "Jackets",
	description: null,
	itemCount: 0,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
};
const definition = (
	id: string,
	label: string,
): InventoryPropertyDefinition => ({
	id,
	categoryId: category.id,
	label,
	valueType: "text",
	required: false,
	identifyingPosition: null,
	retiredAt: null,
	options: [],
});
const definitions = [
	definition("44444444-4444-4444-8444-444444444444", "Colour"),
	definition("55555555-5555-4555-8555-555555555555", "Size"),
];

beforeEach(async () => {
	await page.viewport(1280, 900);
	setPageParams({ categoryId: category.id });
	getClient().setConfig({
		retry: 0,
		kyOptions: {
			fetch: async (input: RequestInfo | URL) => {
				const url = input instanceof Request ? input.url : String(input);
				return Response.json({
					data: url.includes("definitions")
						? { definitions }
						: { categories: [category] },
				});
			},
		},
	});
});
afterEach(() => setPageParams({}));

const open = () => renderWithQueryClient(Categories, {});
type Screen = Awaited<ReturnType<typeof open>>;
const edit = (screen: Screen, label: string) =>
	userEvent.click(
		screen
			.getByRole("article")
			.filter({ hasText: label })
			.getByRole("button", { name: "Edit property" }),
	);
const label = (screen: Screen) =>
	screen.getByRole("textbox", { name: "Label", exact: true });

test("a refusal does not follow the user into another property", async () => {
	remote.reply = async () => ({ ok: false, error: "That label is taken" });
	const screen = await open();
	await edit(screen, "Colour");
	await userEvent.click(screen.getByRole("button", { name: "Save property" }));
	await expect.element(screen.getByText("That label is taken")).toBeVisible();

	await edit(screen, "Size");
	await expect.element(label(screen)).toHaveValue("Size");
	await expect
		.element(screen.getByText("That label is taken"))
		.not.toBeInTheDocument();
});

test("opening another property right after a save keeps it open", async () => {
	const screen = await open();
	await edit(screen, "Colour");
	await userEvent.click(screen.getByRole("button", { name: "Save property" }));
	await expect
		.element(screen.getByRole("button", { name: "Saved" }))
		.toBeVisible();

	await edit(screen, "Size");
	// Longer than the 650 ms the saved editor stays up.
	await new Promise((resolve) => setTimeout(resolve, 900));
	await expect.element(label(screen)).toHaveValue("Size");
});
