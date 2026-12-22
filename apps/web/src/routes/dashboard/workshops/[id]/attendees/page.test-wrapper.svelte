<script lang="ts">
import type { QueryClient } from "@tanstack/svelte-query";
import type { ComponentProps } from "svelte";
import Wrapper from "#lib/components/workshops/workshop-query.test-wrapper.svelte";
import Page from "./+page.svelte";

let {
	queryClient,
	...page
}: ComponentProps<typeof Page> & { queryClient: QueryClient } = $props();
</script>

<Wrapper {queryClient}><Page {...page} /></Wrapper>
