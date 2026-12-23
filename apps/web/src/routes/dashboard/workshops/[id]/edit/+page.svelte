<script lang="ts">
import WorkshopForm from "#lib/components/workshop-form.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";

const { data } = $props();

function handleSuccess() {
	goto(resolve("dashboard/workshops"));
}
</script>

<div class="w-full space-y-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-bold sm:text-3xl">Edit Workshop</h1>
		<Button variant="outline" href="/dashboard/workshops"
			>Back to Workshops</Button
		>
	</div>

	{#key data.workshop.id}
		<WorkshopForm
			mode="edit"
			initialData={data.initialData}
			onSuccess={handleSuccess}
			priceEditingDisabled={data.priceEditingDisabled}
			workshopStatus={data.workshop.status}
			workshopEditable={data.workshopEditable}
		/>
	{/key}
</div>
