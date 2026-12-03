<!--
	A Beginners' Workshop's optional offer limit, shared by the Schedule and
	settings dialogs: tick the pronouns whose people the automatic offer
	rounds may contact; none ticked offers to everyone. The owning form
	renders one hidden input per value in `value`.
-->
<script lang="ts">
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import {
	OFFER_PRONOUNS,
	type OfferPronoun,
	orderedOfferPronouns,
} from "#lib/beginners-workshops/offer-pronouns.js";

let {
	idPrefix,
	value = $bindable([]),
	legend = "Only offer places to people using",
	issues = [],
}: {
	idPrefix: string;
	value?: OfferPronoun[];
	legend?: string;
	issues?: { message: string }[];
} = $props();

function toggle(pronoun: OfferPronoun, checked: boolean) {
	value = orderedOfferPronouns(
		checked
			? [...value, pronoun]
			: value.filter((chosen) => chosen !== pronoun),
	);
}
</script>

<Field.Set class="gap-2">
	<Field.Legend variant="label" class="mb-0">{legend}</Field.Legend>
	<div class="flex flex-wrap gap-x-5 gap-y-2">
		{#each OFFER_PRONOUNS as option (option.value)}
			{@const id = `${idPrefix}-offer-pronoun-${option.value}`}
			<Field.Field orientation="horizontal" class="w-auto">
				<Checkbox
					{id}
					checked={value.includes(option.value)}
					onCheckedChange={(checked) => toggle(option.value, checked)}
				/>
				<Field.Label for={id} class="font-normal">{option.label}</Field.Label>
			</Field.Field>
		{/each}
	</div>
	<Field.Description>
		Leave all unticked to offer places to everyone. People who didn't give
		pronouns are only offered places at unrestricted workshops. You can still
		add anyone to the workshop yourself.
	</Field.Description>
	{#each issues as issue (issue.message)}
		<Field.Error>{issue.message}</Field.Error>
	{/each}
</Field.Set>
