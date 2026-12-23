<script lang="ts">
import type { ComponentProps } from "svelte";
import WorkshopDoor from "./workshop-door.svelte";
import Wrapper from "./workshop-query.test-wrapper.svelte";

let props: ComponentProps<typeof WorkshopDoor> = $props();
</script>

<Wrapper><WorkshopDoor {...props} /></Wrapper>
