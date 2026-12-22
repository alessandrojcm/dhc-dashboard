import { getClient } from "@dhc/api-client";
import * as v from "valibot";
import { beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithQueryClient } from "#lib/testing/render-with-query-client.js";
import MemberEmails from "./+page.svelte";

const draftSchema = v.object({
	subject: v.string(),
	includeInactive: v.boolean(),
});
type Preview = v.InferOutput<typeof draftSchema> & {
	answer: (recipientCount: number) => void;
	fail: () => void;
};
let previews: Preview[] = [];

beforeEach(() => {
	previews = [];
	getClient().setConfig({
		retry: 0,
		kyOptions: {
			fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
				const request = new Request(input, init);
				if (request.method === "GET") return Response.json({ data: [] });
				const draft = v.parse(draftSchema, await request.json());
				const { promise, resolve } = Promise.withResolvers<Response>();
				previews.push({
					...draft,
					answer: (recipientCount) =>
						resolve(
							Response.json({
								data: {
									html: `<p>${draft.subject}</p>`,
									text: draft.subject,
									recipientCount,
								},
							}),
						),
					fail: () =>
						resolve(
							Response.json(
								{ errors: { detail: "Preview is down" } },
								{ status: 503 },
							),
						),
				});
				return promise;
			},
		},
	});
});

async function compose() {
	const screen = await renderWithQueryClient(MemberEmails, {});
	await userEvent.fill(screen.getByLabelText("Subject"), "Fees");
	await userEvent.click(screen.getByRole("textbox", { name: "Message" }));
	await userEvent.keyboard("Hello");
	await vi.waitFor(() => expect(previews.at(-1)?.subject).toBe("Fees"));
	return {
		screen,
		review: screen.getByRole("button", { name: "Review & send" }),
		inactive: screen.getByRole("checkbox"),
		first: previews.at(-1)!,
	};
}

test("Review & send waits for the answer to the draft on screen", async () => {
	const { screen, review, inactive, first } = await compose();
	await expect.element(review).toBeDisabled();
	first.answer(40);
	await expect.element(screen.getByText("40 recipients")).toBeVisible();
	await expect.element(review).toBeEnabled();

	const asked = previews.length;
	await userEvent.click(inactive);
	await expect.element(review).toBeDisabled();
	await expect.element(screen.getByText("Checking recipients…")).toBeVisible();

	await vi.waitFor(() => expect(previews.length).toBe(asked + 1));
	previews.at(-1)?.answer(75);
	await expect.element(screen.getByText("75 recipients")).toBeVisible();
	await expect.element(review).toBeEnabled();
});

test("an older preview arriving late does not replace the newer one", async () => {
	const { screen, review, inactive, first } = await compose();
	await userEvent.click(inactive);
	await vi.waitFor(() => expect(previews.at(-1)?.includeInactive).toBe(true));

	previews.at(-1)?.answer(75);
	await expect.element(screen.getByText("75 recipients")).toBeVisible();
	first.answer(40);
	await new Promise((resolve) => setTimeout(resolve, 200));
	await expect.element(screen.getByText("75 recipients")).toBeVisible();
	await expect.element(review).toBeEnabled();
});

test("a failed preview blocks sending until it is tried again", async () => {
	const { screen, review, first } = await compose();
	first.fail();
	await expect.element(screen.getByText("Preview is down")).toBeVisible();
	await expect.element(review).toBeDisabled();

	const asked = previews.length;
	await userEvent.click(screen.getByRole("button", { name: "Try again" }));
	await vi.waitFor(() => expect(previews.length).toBe(asked + 1));
	previews.at(-1)?.answer(12);
	await expect.element(review).toBeEnabled();
});
