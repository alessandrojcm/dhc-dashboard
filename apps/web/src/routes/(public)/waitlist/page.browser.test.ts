import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { stubRemoteForms } from "#lib/testing/remote-form-replies.js";
import { SocialMediaConsent } from "#lib/types.js";
import { submitWaitlist } from "./data.remote";
import Page from "./+page.svelte";

const remote = stubRemoteForms();

test("a refusal shows beside the form and keeps what was typed", async () => {
	remote.reply = async () => ({ ok: false, error: "The waitlist just closed" });
	const screen = await render(Page, {
		data: { session: null, genders: ["woman"] },
	});
	submitWaitlist.fields.set({
		firstName: "Ada",
		lastName: "Lovelace",
		email: "ada@example.com",
		phoneNumber: "+353838774532",
		dateOfBirth: "1990-01-01",
		gender: "woman",
		pronouns: "",
		medicalConditions: "",
		socialMediaConsent: SocialMediaConsent.no,
	});

	await userEvent.click(screen.getByRole("button", { name: "Submit" }));

	await expect
		.element(screen.getByRole("alert"))
		.toHaveTextContent("The waitlist just closed");
	await expect.element(screen.getByLabelText("First name")).toHaveValue("Ada");

	// The kept values are complete: the same form submits again as it stands.
	remote.reply = async () => ({ ok: true });
	await userEvent.click(screen.getByRole("button", { name: "Submit" }));
	await expect
		.element(screen.getByText(/You have been added to the waitlist/))
		.toBeVisible();
});
