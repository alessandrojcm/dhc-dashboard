<script lang="ts">
import type { LayoutData } from "./$types";
import { SidebarProvider } from "#lib/components/ui/sidebar/index.js";
import DashboardSidebar from "#lib/components/ui/DashboardSidebar.svelte";
import { page } from "$app/state";
import * as Breadcrumb from "#lib/components/ui/breadcrumb/index.js";
import { createMutation, createQuery } from "@tanstack/svelte-query";
import { goto } from "$app/navigation";
import { refreshAll, invalidate } from "$app/navigation";
import { resolve } from "$app/paths";
import {
	inventoryCategoriesIndexOptions,
	membersMeOptions,
	authSessionDeleteSession,
	notificationsPushUnsubscribeMutation,
} from "@dhc/api-client";
import { browserPushManager } from "#lib/notifications/web-push/browser.js";
import { forgetPushSubscription } from "#lib/notifications/web-push/workflow.js";
import type { Snippet } from "svelte";
import { formatCivilDate } from "#lib/club-calendar.js";
import {
	BEGINNERS_WORKSHOP_SECTIONS,
	isBeginnersWorkshopSection,
} from "#lib/beginners-workshops/sections.js";

let { children, data }: { data: LayoutData; children: Snippet } = $props();
let paths = $derived.by(() => page.url.pathname.split("/"));
const isBeginnersWorkshopPage = $derived(
	isBeginnersWorkshopSection(page.route.id),
);
const userDataQuery = createQuery(() => ({
	...membersMeOptions(),
	experimental_prefetchInRender: true,
	enabled: true,
	select: (response) => ({
		firstName: response.data.firstName,
		lastName: response.data.lastName,
		email: response.data.email,
		id: response.data.id,
		phoneNumber: response.data.phoneNumber ?? "",
		customerId: response.data.customerId ?? undefined,
	}),
}));
const CATEGORY_DETAIL_ROUTE = "/dashboard/inventory/categories/[[categoryId]]";
const ITEM_DETAIL_ROUTE = "/dashboard/inventory/items/[[itemId]]";
const breadcrumbCategoriesQuery = createQuery(() => ({
	...inventoryCategoriesIndexOptions(),
	enabled:
		page.route.id === CATEGORY_DETAIL_ROUTE && Boolean(page.params.categoryId),
	select: (response) => response.data.categories,
}));

/**
 * ALE-164: sign out via `DELETE /api/auth/session` (Phoenix revokes the
 * session token and clears the `_dhc_session` cookie). The generated
 * client sends the cookie with `credentials: 'include'`; no Supabase
 * `auth.signOut()` call remains.
 */
const unsubscribePush = createMutation(() =>
	notificationsPushUnsubscribeMutation(),
);

async function logout() {
	// ALE-299: drop this browser's Web Push subscription first, while the
	// session cookie can still authorise removing the server row. Otherwise a
	// shared device keeps receiving the departing member's notifications until
	// the next member opens the notification centre. Best-effort.
	try {
		await forgetPushSubscription({
			browser: await browserPushManager(),
			server: {
				unregister: async (endpoint) => {
					await unsubscribePush.mutateAsync({ body: { endpoint } });
					return true;
				},
			},
		});
	} catch {
		// Never block sign-out on push cleanup.
	}
	try {
		await authSessionDeleteSession();
	} catch {
		// Even if Phoenix is unreachable, clear the local session and
		// redirect — the cookie will expire on its own.
	}
	await refreshAll();
	await invalidate("phoenix:session");
	await goto(resolve("auth"), { replace: true, refreshAll: true });
}

function getLink(item: string): string {
	let index = paths.indexOf(item);
	if (index === -1) {
		return "#";
	}
	return paths.slice(0, index + 1).join("/");
}

// Routes whose breadcrumb shows a workshop id segment. Their loads already
// fetch the workshop, so `page.data` (merged across all loads) carries the
// title — swap the raw id for it, falling back to a generic label.
const WORKSHOP_ID_ROUTES = new Set([
	"/dashboard/workshops/[id]/edit",
	"/dashboard/workshops/[id]/attendees",
	"/dashboard/workshops/[id]/door",
]);

function getBreadcrumbLabel(item: string, index: number): string {
	if (paths[index - 1] === "dashboard" && item === "beginners-workshop") {
		return "Beginners' Workshops";
	}
	if (paths[index - 1] === "beginners-workshop") {
		const section = BEGINNERS_WORKSHOP_SECTIONS.find(({ id }) => id === item);
		if (section) return section.label;
	}
	if (
		item === page.params.workshopId &&
		page.route.id?.startsWith("/dashboard/beginners-workshop/workshops/")
	) {
		// The Manage page loads `console`, the door page `workshop`.
		// SAFETY: on these routes `workshop` is the door load's
		// BeginnersWorkshopDoor, whose civil `date` is all that is read.
		const date =
			page.data.console?.workshop.date ??
			(page.data.workshop as { date?: string } | undefined)?.date;
		return date ? formatCivilDate(date) : "Workshop";
	}
	const isMemberProfile =
		page.route.id === "/dashboard/members/[memberId]" &&
		index === paths.length - 1;
	if (isMemberProfile) {
		return userDataQuery.data?.id === page.params.memberId
			? "My profile"
			: "Member profile";
	}
	if (item === page.params.id && WORKSHOP_ID_ROUTES.has(page.route.id ?? "")) {
		// SAFETY: the attendees and door loads return Phoenix's WorkshopAttendeesResponse
		// envelope verbatim (`{ data: { workshop } }`); only `title` is read.
		const attendeesEnvelope = page.data.attendeesResponse as
			| { data?: { workshop?: { title?: string } } }
			| undefined;

		const workshop = page.data.workshop ?? attendeesEnvelope?.data?.workshop;
		return workshop?.title || "Workshop";
	}

	if (
		page.route.id === CATEGORY_DETAIL_ROUTE &&
		item === page.params.categoryId
	) {
		return (
			breadcrumbCategoriesQuery.data?.find(
				(category) => category.id === page.params.categoryId,
			)?.name ?? "Category"
		);
	}
	if (page.route.id === ITEM_DETAIL_ROUTE && item === page.params.itemId) {
		return item === "new" ? "Add item" : item;
	}
	return item.replaceAll("-", " ");
}
</script>

<svelte:head>
	<title>Dublin Hema Club - Dashboard</title>
</svelte:head>
<a
	href="#dashboard-content"
	class="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:fixed focus:left-4 focus:top-4 focus:not-sr-only"
	>Skip to dashboard content</a
>
<SidebarProvider class="min-h-svh bg-background">
	<DashboardSidebar
		{logout}
		userData={userDataQuery.promise}
		navData={data.navData}
	/>
	<main
		id="dashboard-content"
		class={["min-w-0 w-full", isBeginnersWorkshopPage && "lg:h-dvh"]}
	>
		<header
			class="sticky top-0 z-20 shrink-0 border-b border-border/70 bg-background/90 px-4 py-3 backdrop-blur-md sm:px-6"
		>
			<div class="flex items-center gap-4">
				<div
					class="ml-14 hidden border-r border-border pr-4 text-xs font-bold uppercase tracking-[0.18em] text-primary sm:block md:ml-0"
				>
					Dashboard
				</div>
				<Breadcrumb.Root>
					<Breadcrumb.List class="ml-14 md:ml-0">
						<!-- The pathname's leading "/" splits into an empty first segment: skip it. -->
						{#each paths as item, index (index)}
							{#if item === ""}{:else if index !== paths.length - 1}
								<Breadcrumb.Item>
									<Breadcrumb.Link class="capitalize" href={getLink(item)}>
										{getBreadcrumbLabel(item, index)}
									</Breadcrumb.Link>
								</Breadcrumb.Item>
							{:else}
								<Breadcrumb.Item>
									<Breadcrumb.Page class="capitalize">
										{getBreadcrumbLabel(item, index)}
									</Breadcrumb.Page>
								</Breadcrumb.Item>
							{/if}
							{#if item !== "" && index < paths.length - 1}
								<Breadcrumb.Separator>/</Breadcrumb.Separator>
							{/if}
						{/each}
					</Breadcrumb.List>
				</Breadcrumb.Root>
			</div>
		</header>
		<div
			class={[
				"w-full",
				isBeginnersWorkshopPage && "lg:min-h-0 lg:flex-1 lg:overflow-hidden",
			]}
		>
			{@render children()}
		</div>
	</main>
</SidebarProvider>

<style>
main {
	flex: 1;
	display: flex;
	flex-direction: column;
	width: 100%;
	margin: 0 auto;
	box-sizing: border-box;
	/* `clip`, not `hidden`: `hidden` makes <main> a scroll container, so the
	   sticky header stops sticking wherever the document scrolls instead. */
	overflow-x: clip;
}

@media (min-width: 768px) {
	main {
		width: calc(100vw - var(--sidebar-width));
	}
}
</style>
