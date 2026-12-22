import "../../../../app.css";
import { getClient } from "@dhc/api-client";
import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { stubRemoteForms } from "#lib/testing/remote-form-replies.js";
import { renderWithQueryClient } from "#lib/testing/render-with-query-client.js";
import Containers from "./+page.svelte";

const remote = stubRemoteForms();
const requests: string[] = [];
const atticId = "11111111-1111-4111-8111-111111111111";
const barnId = "22222222-2222-4222-8222-222222222222";
const container = (id: string, name: string) => ({
	id,
	name,
	description: null,
	parentContainerId: null,
	parentContainer: null,
	itemCount: 0,
	archivedAt: null,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
});

beforeEach(async () => {
	await page.viewport(1280, 900);
	requests.length = 0;
	getClient().setConfig({
		retry: 0,
		kyOptions: {
			fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
				const request = new Request(input, init);
				requests.push(`${request.method} ${new URL(request.url).pathname}`);
				if (request.method === "DELETE")
					return new Response(null, { status: 204 });
				return Response.json({
					data: {
						containers: [
							container(atticId, "Attic"),
							container(barnId, "Barn"),
						],
					},
				});
			},
		},
	});
});

const open = () => renderWithQueryClient(Containers, {});
type Screen = Awaited<ReturnType<typeof open>>;
const edit = (screen: Screen, name: string) =>
	userEvent.click(
		screen
			.getByRole("article")
			.filter({ hasText: name })
			.getByRole("button", { name: "Edit / move" }),
	);

test("a refusal does not follow the user into another container", async () => {
	remote.reply = async () => ({ ok: false, error: "That name is taken" });
	const screen = await open();
	await edit(screen, "Attic");
	await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await expect.element(screen.getByText("That name is taken")).toBeVisible();

	await edit(screen, "Barn");
	await expect.element(screen.getByLabelText("Name")).toHaveValue("Barn");
	await expect
		.element(screen.getByText("That name is taken"))
		.not.toBeInTheDocument();
});

test("opening another container right after a save keeps it open", async () => {
	const screen = await open();
	await edit(screen, "Attic");
	await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await expect
		.element(screen.getByRole("button", { name: "Saved" }))
		.toBeVisible();

	await edit(screen, "Barn");
	// Longer than the 650 ms the saved editor stays up.
	await new Promise((resolve) => setTimeout(resolve, 900));
	await expect.element(screen.getByLabelText("Name")).toHaveValue("Barn");
	await expect
		.element(screen.getByRole("heading", { name: "Edit container" }))
		.toBeVisible();
});

test("deleting asks first", async () => {
	const screen = await open();
	const ask = () =>
		userEvent.click(screen.getByRole("button", { name: "Delete Attic" }));
	const dialog = screen.getByRole("alertdialog", { name: "Delete Attic?" });

	await ask();
	await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
	await expect.element(dialog).not.toBeInTheDocument();
	expect(requests.filter((request) => request.startsWith("DELETE"))).toEqual(
		[],
	);

	await ask();
	await userEvent.click(
		dialog.getByRole("button", { name: "Delete container" }),
	);
	await expect.element(dialog).not.toBeInTheDocument();
	expect(requests).toContain(`DELETE /api/inventory/containers/${atticId}`);
});
