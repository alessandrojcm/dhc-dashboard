<!--
	ALE-378: Schedule one or several Beginners' Workshops in one go. The
	dates share a venue, start time, capacity, fee and payment window; each
	date may override its Payment Cutoff date and contact-from date. Phoenix
	applies every default and rule — this form only collects values.
	ALE-379: optional Staff, shared by every date.
	ALE-441: the optional destination, shared by every date; each
	scheduled workshop then owns its copy.
	Each date may also limit its automatic offers to some pronouns (an
	International Women's Day workshop in a season of ordinary ones).
-->
<script lang="ts">
import type { BeginnersWorkshopStaffCandidate } from "@dhc/api-client";
import { CalendarPlus, Plus, Trash2 } from "@lucide/svelte";
import type { DateValue } from "@internationalized/date";
import { civilCalendarDate } from "#lib/club-calendar.js";
import { toast } from "svelte-sonner";
import { Button } from "#lib/components/ui/button/index.js";
import DatePicker from "#lib/components/ui/date-picker.svelte";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import {
	MAX_SCHEDULED_AT_ONCE,
	scheduleWorkshopsSchema,
	VENUE_MAX,
} from "#lib/schemas/beginnersWorkshop.js";
import DestinationInput from "#lib/components/destination-input.svelte";
import OfferPronounsPicker from "#lib/components/beginners-workshops/offer-pronouns-picker.svelte";
import type { OfferPronoun } from "#lib/beginners-workshops/offer-pronouns.js";
import StaffPickers from "./staff-pickers.svelte";
import WorkshopDialog from "#lib/components/beginners-workshops/workshop-dialog.svelte";
import { scheduleWorkshops } from "./workshops.remote";

let {
	open = $bindable(false),
	candidates = [],
}: { open?: boolean; candidates?: BeginnersWorkshopStaffCandidate[] } =
	$props();

const form = scheduleWorkshops;
const fields = form.fields;
let dateCount = $state(1);
let formError = $state<string | null>(null);
let coach = $state("");
let assistants = $state<string[]>([]);
// One offer limit per date row, kept beside the rows so removing a row
// takes its limit with it.
let rowPronouns = $state<OfferPronoun[][]>([[]]);

type DateKey = "date" | "paymentCutoffDate" | "contactFromDate";

function pickerValue(index: number, key: DateKey): DateValue | undefined {
	const value = fields.workshops[index]?.[key].value();
	return value ? civilCalendarDate(value) : undefined;
}

function setDate(index: number, key: DateKey, value: DateValue | undefined) {
	if (value) fields.workshops[index]?.[key].set(value.toString());
}

function addDate() {
	if (dateCount < MAX_SCHEDULED_AT_ONCE) {
		dateCount += 1;
		rowPronouns.push([]);
	}
}

function removeDate(index: number) {
	const rows = fields.workshops.value() ?? [];
	fields.workshops.set(rows.filter((_, row) => row !== index));
	rowPronouns = rowPronouns.filter((_, row) => row !== index);
	if (rowPronouns.length === 0) rowPronouns = [[]];
	dateCount = Math.max(1, dateCount - 1);
}

function reset() {
	dateCount = 1;
	formError = null;
	coach = "";
	assistants = [];
	rowPronouns = [[]];
}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(next) => {
		if (!next) reset();
	}}
>
	<WorkshopDialog wide>
		<Dialog.Header>
			<Dialog.Title>Schedule Beginners' Workshops</Dialog.Title>
			<Dialog.Description>
				Set up one or more dates with shared workshop details. No emails are
				sent when you save.
			</Dialog.Description>
		</Dialog.Header>

		<form
			{...form.preflight(scheduleWorkshopsSchema).enhance(async (instance) => {
				formError = null;
				if (!(await instance.submit())) return;
				const result = instance.result;
				if (result?.ok) {
					toast.success(
						result.data.length === 1
							? "Scheduled 1 Beginners' Workshop"
							: `Scheduled ${result.data.length} Beginners' Workshops`,
					);
					instance.element.reset();
					reset();
					open = false;
				} else if (result) {
					formError = result.error;
				}
			})}
			class="grid gap-5"
			aria-label="Schedule Beginners' Workshops"
		>
			<h3 class="text-base font-semibold">Workshop details</h3>
			<Field.Group class="grid gap-4 sm:grid-cols-[1fr_8rem_8rem]">
				<Field.Field>
					{@const props = fields.venue.as("text")}
					<Field.Label for={props.name}>Venue</Field.Label>
					<Input {...props} id={props.name} maxlength={VENUE_MAX} />
					{#each fields.venue.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
				<Field.Field>
					{@const props = fields.startTime.as("time", "18:30")}
					<Field.Label for={props.name}>Start time</Field.Label>
					<Input {...props} id={props.name} />
					{#each fields.startTime.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
				<Field.Field>
					{@const props = fields.endTime.as("time")}
					<Field.Label for={props.name}>End time</Field.Label>
					<Input {...props} id={props.name} />
					{#each fields.endTime.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
			</Field.Group>

			<DestinationInput {fields} />

			<Field.Group class="grid gap-4 sm:grid-cols-3">
				<Field.Field>
					{@const props = fields.capacity.as("number", 16)}
					<Field.Label for={props.name}>Capacity</Field.Label>
					<Input {...props} id={props.name} min="1" step="1" />
					{#each fields.capacity.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
				<Field.Field>
					{@const props = fields.fee.as("number", 40)}
					<Field.Label for={props.name}>Fee (€)</Field.Label>
					<Input {...props} id={props.name} min="0.01" step="0.01" />
					{#each fields.fee.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
				<Field.Field>
					{@const props = fields.paymentWindowDays.as("number", 7)}
					<Field.Label for={props.name}>Reply period (days)</Field.Label>
					<Input {...props} id={props.name} min="1" step="1" />
					{#each fields.paymentWindowDays.issues() as issue (issue.message)}
						<Field.Error>{issue.message}</Field.Error>
					{/each}
				</Field.Field>
			</Field.Group>

			<fieldset class="grid gap-4 border-t pt-5">
				<legend class="mb-2 text-sm font-medium">Dates</legend>
				<p class="text-sm leading-5 text-muted-foreground">
					Leave the payment deadline blank for 3 days before the start, and the
					offer start date blank to start contacting from today.
				</p>
				{#each { length: dateCount }, index (index)}
					{@const row = fields.workshops[index]}
					<div
						class="grid items-start gap-4 rounded-lg border bg-field p-4 sm:grid-cols-3"
						data-testid="schedule-date-row"
					>
						<div class="flex items-center justify-between sm:col-span-3">
							<p class="font-semibold">Workshop {index + 1}</p>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label={`Remove date ${index + 1}`}
								disabled={dateCount === 1}
								onclick={() => removeDate(index)}><Trash2 /></Button
							>
						</div>
						<Field.Field>
							{@const { value: _date, ...props } = row.date.as("text")}
							<Field.Label for={props.name}>Workshop date</Field.Label>
							<DatePicker
								{...props}
								id={props.name}
								label={`Workshop date ${index + 1}`}
								value={pickerValue(index, "date")}
								onValueChange={(value) => setDate(index, "date", value)}
							/>
							{#each row.date.issues() as issue (issue.message)}
								<Field.Error>{issue.message}</Field.Error>
							{/each}
						</Field.Field>
						<Field.Field>
							{@const { value: _cutoff, ...props } =
								row.paymentCutoffDate.as("text")}
							<Field.Label for={props.name}>Payment deadline</Field.Label>
							<DatePicker
								{...props}
								id={props.name}
								label={`Payment deadline ${index + 1}`}
								value={pickerValue(index, "paymentCutoffDate")}
								onValueChange={(value) =>
									setDate(index, "paymentCutoffDate", value)}
							/>
							{#each row.paymentCutoffDate.issues() as issue (issue.message)}
								<Field.Error>{issue.message}</Field.Error>
							{/each}
						</Field.Field>
						<Field.Field>
							{@const { value: _contact, ...props } =
								row.contactFromDate.as("text")}
							<Field.Label for={props.name}>Start offering places</Field.Label>
							<DatePicker
								{...props}
								id={props.name}
								label={`Start offering places ${index + 1}`}
								value={pickerValue(index, "contactFromDate")}
								onValueChange={(value) =>
									setDate(index, "contactFromDate", value)}
							/>
							{#each row.contactFromDate.issues() as issue (issue.message)}
								<Field.Error>{issue.message}</Field.Error>
							{/each}
						</Field.Field>
						<div class="sm:col-span-3">
							{#each rowPronouns[index] ?? [] as pronoun, at (pronoun)}
								<input {...row.offerPronouns[at].as("hidden", pronoun)} />
							{/each}
							<OfferPronounsPicker
								idPrefix={`schedule-${index}`}
								bind:value={rowPronouns[index]}
								issues={row.offerPronouns.issues() ?? []}
							/>
						</div>
					</div>
				{/each}
				{#each fields.workshops.issues() as issue (issue.message)}
					<Field.Error>{issue.message}</Field.Error>
				{/each}
				<Button
					type="button"
					variant="outline"
					class="justify-self-start"
					disabled={dateCount >= MAX_SCHEDULED_AT_ONCE}
					onclick={addDate}
				>
					<Plus /> Add another date
				</Button>
			</fieldset>

			<fieldset class="grid gap-3 border-t pt-5">
				<legend class="mb-2 text-sm font-medium">Staff (optional)</legend>
				{#if coach}
					<input {...fields.coachPrincipalId.as("hidden", coach)} />
				{/if}
				{#each assistants as assistant, index (assistant)}
					<input
						{...fields.assistantPrincipalIds[index].as("hidden", assistant)}
					/>
				{/each}
				<StaffPickers
					idPrefix="schedule"
					{candidates}
					bind:coach
					bind:assistants
					coachIssues={fields.coachPrincipalId.issues() ?? []}
					assistantIssues={fields.assistantPrincipalIds.issues() ?? []}
				/>
				<p class="text-sm leading-5 text-muted-foreground">
					Every date gets the same Staff. You can change them until attendance
					is final. The workshop shows a staffing alert if neither a coach nor
					assistants are assigned.
				</p>
			</fieldset>

			{#if formError}
				<p class="text-sm text-destructive" role="alert">{formError}</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}
					>Cancel</Button
				>
				<Button type="submit" disabled={!!form.pending}>
					<CalendarPlus />
					{form.pending
						? "Scheduling…"
						: dateCount === 1
							? "Schedule workshop"
							: `Schedule ${dateCount} workshops`}
				</Button>
			</Dialog.Footer>
		</form>
	</WorkshopDialog>
</Dialog.Root>
