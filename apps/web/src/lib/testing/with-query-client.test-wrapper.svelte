<!-- Use through `renderWithQueryClient`, which types the props. -->
<script lang="ts">
import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
import type { Component, ComponentProps } from "svelte";
import { Toaster } from "svelte-sonner";

let {
	component: Subject,
	componentProps,
}: {
	component: Component;
	componentProps: ComponentProps<Component>;
} = $props();
const queryClient = new QueryClient({
	defaultOptions: { queries: { retry: false } },
});
</script>

<QueryClientProvider client={queryClient}>
	<Subject {...componentProps} />
</QueryClientProvider>
<Toaster />
