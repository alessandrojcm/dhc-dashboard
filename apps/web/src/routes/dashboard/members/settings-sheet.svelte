<script lang="ts">
import * as Sheet from "#lib/components/ui/sheet/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { Lock } from "@lucide/svelte";
import { toast } from "svelte-sonner";
import { updateMemberSettings } from "./data.remote";
import { initForm } from "#lib/utils/init-form.svelte.js";

const props: {
	initialValue: string;
} = $props();
let isOpen = $state(false);
// Kept here, not read from the remote form: its `result` outlives the sheet.
let saveError = $state<string | null>(null);

initForm(updateMemberSettings, () => ({
	insuranceFormLink: props.initialValue,
}));

const settingsForm = updateMemberSettings.enhance(async (form) => {
	saveError = null;
	if (!(await form.submit()) || !form.result) return;
	if (!form.result.ok) {
		saveError = form.result.error;
		return;
	}
	toast.success("Settings updated successfully");
	isOpen = false;
});

function openSettings() {
	saveError = null;
	isOpen = true;
}
</script>

<Button variant="outline" onclick={openSettings}>
	<Lock class="mr-2 h-4 w-4" />
	Settings
</Button>

<Sheet.Root bind:open={isOpen}>
	<Sheet.Content class="w-full">
		<Sheet.Header>
			<Sheet.Title>Settings</Sheet.Title>
			<Sheet.Description
				>Configure your members settings here.</Sheet.Description
			>
		</Sheet.Header>
		<form {...settingsForm} class="space-y-4 mt-4 p-8">
			<Field.Field>
				{@const fieldProps =
					updateMemberSettings.fields.insuranceFormLink.as("url")}
				<Field.Label for={fieldProps.name}>HEMA Insurance Form Link</Field.Label
				>
				<Input
					{...fieldProps}
					id={fieldProps.name}
					placeholder="https://example.com/insurance-form"
				/>
				{#each updateMemberSettings.fields.insuranceFormLink.issues() as issue (issue.message)}
					<Field.Error>{issue.message}</Field.Error>
				{/each}
			</Field.Field>
			{#if saveError}
				<Field.Error>{saveError}</Field.Error>
			{/if}
			<Button
				type="submit"
				class="w-full"
				disabled={!!updateMemberSettings.pending}>Save Settings</Button
			>
		</form>
	</Sheet.Content>
</Sheet.Root>
