import { expect, test } from "vitest";
import { render } from "vitest-browser-svelte";
import MemberFreshness from "./member-freshness.svelte";

test("the age ticks on screen, but only state changes are announced", async () => {
	const screen = await render(MemberFreshness, {
		isFetching: false,
		cache: { fetchedAt: new Date().toISOString(), ttlSeconds: 3 },
	});
	const status = screen.getByRole("status");
	const announced = [status.element().textContent];
	const observer = new MutationObserver(() => {
		announced.push(status.element().textContent);
	});
	observer.observe(status.element(), {
		characterData: true,
		childList: true,
		subtree: true,
	});

	await expect
		.element(screen.getByText("Members fetched 2s ago"))
		.toBeVisible();
	await expect
		.element(screen.getByText("Member list stale — fetched 4s ago"), {
			timeout: 6_000,
		})
		.toBeVisible();
	observer.disconnect();

	expect(announced).toEqual(["Member list up to date", "Member list stale"]);
});
