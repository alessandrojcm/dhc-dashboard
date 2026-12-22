import dayjs from "dayjs";
import { toast as sonner } from "svelte-sonner";
import type { ComponentProps } from "svelte";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { stubRemoteForms } from "#lib/testing/remote-form-replies.js";
import { renderWithQueryClient } from "#lib/testing/render-with-query-client.js";
import { SocialMediaConsent } from "#lib/types.js";
import ProfilePage from "./+page.svelte";

const remote = stubRemoteForms();

function profile(
	id: string,
	firstName: string,
	pausedUntil: string | null,
): ComponentProps<typeof ProfilePage> {
	return {
		data: {
			session: null,
			navData: { navMain: [] },
			canEditSettings: false,
			membersInsuranceFormLink: "",
			profileData: {
				firstName,
				lastName: "Byrne",
				email: `${id}@example.com`,
				phoneNumber: "+353838774532",
				dateOfBirth: "1990-01-01",
				pronouns: "",
				gender: "woman",
				medicalConditions: "",
				nextOfKin: "Kin",
				nextOfKinNumber: "+353838774533",
				weapon: ["longsword"],
				insuranceFormSubmitted: false,
				socialMediaConsent: SocialMediaConsent.no,
			},
			genders: ["woman"],
			weapons: ["longsword"],
			member: {
				id,
				subscription_paused_until: pausedUntil,
				membership_status: pausedUntil ? "paused" : "active",
				inactivity_reason: null,
				discordIdentity: null,
			},
			canUpdate: true,
			canReactivate: false,
			canEditRoles: false,
		},
	};
}

test("a pause belongs to the member on screen, not the one before", async () => {
	const until = dayjs().add(2, "months");
	const label = `Paused until ${until.format("MMM D, YYYY")}`;
	const screen = await renderWithQueryClient(
		ProfilePage,
		profile("member-a", "Aoife", until.toISOString()),
	);
	await expect.element(screen.getByText(label)).toBeVisible();

	await screen.setProps(profile("member-b", "Brian", null));

	await expect
		.element(screen.getByRole("heading", { name: "Edit Brian Byrne" }))
		.toBeVisible();
	await expect.element(screen.getByText(label)).not.toBeInTheDocument();
	await expect
		.element(screen.getByRole("button", { name: "Pause subscription" }))
		.toBeVisible();
});

test("a saved profile's toast is not replayed on the next profile", async () => {
	remote.reply = async () => ({ success: "Profile has been updated!" });
	const first = await renderWithQueryClient(
		ProfilePage,
		profile("member-a", "Aoife", null),
	);
	await userEvent.click(first.getByRole("button", { name: "Save changes" }));
	await expect
		.element(first.getByText("Profile has been updated!"))
		.toBeVisible();
	await first.unmount();
	sonner.dismiss();

	const second = await renderWithQueryClient(
		ProfilePage,
		profile("member-b", "Brian", null),
	);
	await expect
		.element(second.getByRole("heading", { name: "Edit Brian Byrne" }))
		.toBeVisible();
	await new Promise((resolve) => setTimeout(resolve, 200));
	expect(second.getByText("Profile has been updated!").query()).toBeNull();
});
