<script lang="ts">
import type { ComponentProps } from "svelte";
import AttendeeManager from "./attendee-manager.svelte";
import Wrapper from "./workshop-query.test-wrapper.svelte";

let props: ComponentProps<typeof AttendeeManager> = $props();
</script>

<Wrapper><AttendeeManager {...props} /></Wrapper>
