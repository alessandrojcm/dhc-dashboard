<script lang="ts">
import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
import type { Snippet } from "svelte";
import { Toaster } from "svelte-sonner";

interface Props {
	children: Snippet;
	queryClient?: QueryClient;
}

let {
	children,
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	}),
}: Props = $props();
</script>

<QueryClientProvider client={queryClient}>
	{@render children()}
	<Toaster />
</QueryClientProvider>
