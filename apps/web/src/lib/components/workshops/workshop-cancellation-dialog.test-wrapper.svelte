<script lang="ts">
import type { ComponentProps } from "svelte";
import WorkshopCancellationDialog from "./workshop-cancellation-dialog.svelte";
import Wrapper from "./workshop-query.test-wrapper.svelte";

let props: ComponentProps<typeof WorkshopCancellationDialog> = $props();
</script>

<Wrapper><WorkshopCancellationDialog {...props} /></Wrapper>
