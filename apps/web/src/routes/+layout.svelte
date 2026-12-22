<script lang="ts">
import "../app.css";
import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
import { SvelteQueryDevtools } from "@tanstack/svelte-query-devtools";
import { Toaster } from "#lib/components/ui/sonner/index.js";
import type { Snippet } from "svelte";
import { onMount } from "svelte";
import { browser, dev } from "$app/env";
import { configureBrowserApiClient } from "#lib/api-client.js";
import { startDeferredTelemetry } from "#lib/telemetry/deferred.js";
import type { LayoutData } from "./$types";

const { children, data }: { children: Snippet; data: LayoutData } = $props();
const session = $derived(data.session);
const queryClient = new QueryClient();
let hydrated = $state(false);

if (browser) {
	// ALE-164: the dashboard authenticates through the Phoenix `_dhc_session`
	// cookie. The browser sends it automatically with
	// `credentials: 'include'` on every request to the Phoenix API; no
	// Supabase JWT getter is needed. `configureClient` sets `credentials`
	// once so the generated `@dhc/api-client` carries the cookie.
	configureBrowserApiClient();
}

onMount(() => {
	hydrated = true;

	if (!dev) {
		void startDeferredTelemetry({
			url: window.location.href,
			person: () => session?.principal,
		});
	}
});

// ALE-164: no Supabase `onAuthStateChange` listener. Session invalidation
// is explicit: `invalidate("phoenix:session")` (e.g. after sign-in or
// sign-out) re-runs the root layout load, which re-reads the session
// projection from Phoenix. Child components (e.g. the dashboard logout
// handler) call `refreshAll()` directly.
</script>

<div class="app" data-app-hydrated={hydrated}>
	<QueryClientProvider client={queryClient}>
		{@render children()}
		<SvelteQueryDevtools />
	</QueryClientProvider>
	<Toaster />
</div>

<style lang="postcss">
.app {
	display: flex;
	flex-direction: column;
	min-height: 100vh;
}
</style>
