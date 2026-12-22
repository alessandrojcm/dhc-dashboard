import { toast as sonner } from "svelte-sonner";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { stubRemoteForms } from "#lib/testing/remote-form-replies.js";
import { renderWithQueryClient } from "#lib/testing/render-with-query-client.js";
import SettingsSheet from "./settings-sheet.svelte";

const remote = stubRemoteForms();
const open = () =>
	renderWithQueryClient(SettingsSheet, {
		initialValue: "https://example.com/form",
	});

test("a refusal stays in the sheet, and is gone when it is opened again", async () => {
	remote.reply = async () => ({ ok: false, error: "Settings are locked" });
	const screen = await open();
	await userEvent.click(screen.getByRole("button", { name: "Settings" }));
	await userEvent.click(screen.getByRole("button", { name: "Save Settings" }));
	await expect.element(screen.getByText("Settings are locked")).toBeVisible();

	await userEvent.keyboard("{Escape}");
	await expect
		.element(screen.getByRole("button", { name: "Save Settings" }))
		.not.toBeInTheDocument();
	await userEvent.click(screen.getByRole("button", { name: "Settings" }));
	await expect
		.element(screen.getByRole("button", { name: "Save Settings" }))
		.toBeVisible();
	await expect
		.element(screen.getByText("Settings are locked"))
		.not.toBeInTheDocument();
});

test("the success toast is not replayed when the page is opened again", async () => {
	const first = await open();
	await userEvent.click(first.getByRole("button", { name: "Settings" }));
	await userEvent.click(first.getByRole("button", { name: "Save Settings" }));
	const toast = first.getByText("Settings updated successfully");
	await expect.element(toast).toBeVisible();
	await first.unmount();
	await expect.element(toast).not.toBeInTheDocument();

	sonner.dismiss();
	const second = await open();
	await expect
		.element(second.getByRole("button", { name: "Settings" }))
		.toBeVisible();
	await new Promise((resolve) => setTimeout(resolve, 200));
	expect(second.getByText("Settings updated successfully").query()).toBeNull();
});
