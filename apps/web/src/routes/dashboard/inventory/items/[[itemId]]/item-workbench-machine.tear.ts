/**
 * Tear model of the Items page's command answers and draft rebasing
 * (ALE-416, ALE-451).
 *
 * Drives the real `itemWorkbenchMachine` while managing one item, with the
 * controller's effects wired the way `item-workbench.svelte.ts` wires them:
 * `adopt` writes the show read, `rebase` applies the real `rebasedDrafts`.
 * The operator types into the details, placement and maintenance forms and
 * submits them; a stand-in Phoenix commits each command when it is submitted
 * and its answer arrives later, in any order. Checks what the moduledocs
 * promise: the submitting form starts again from the answer, another form's
 * unsaved edit survives an answer that did not change what it edits, and
 * Phoenix stays the authority (the show read and the drafts settle on
 * Phoenix's item once every answer arrived). The controller's `refreshItem`
 * refetch is left out, so the sequencing alone must keep an older answer
 * that arrives last from regressing the item.
 *
 * Run: `npx tear test 'src/routes/dashboard/inventory/items/[[itemId]]/item-workbench-machine.tear.ts'`
 * (needs Bun on PATH).
 */
import type { InventoryOperatorItem } from "@dhc/api-client";
import {
	assert,
	choice,
	expect,
	host,
	test,
	type Choice,
} from "@anomaly/tear/mbt";
import { createActor, type Actor } from "xstate";
import "../../../../../lib/testing/bun-lib-imports.js";
import type { ItemDrafts } from "./item-drafts.js";
import type { ItemCommand } from "./item-workbench-machine.js";

const { itemDrafts, rebasedDrafts } = await import("./item-drafts.js");
const { itemWorkbenchMachine } = await import("./item-workbench-machine.js");

const RACK = "55555555-5555-4555-8555-555555555555";
const CUPBOARD = "66666666-6666-4666-8666-666666666666";
const LOCKER = "77777777-7777-4777-8777-777777777777";
const ROUTE = "item-000001";

function initialItem(): InventoryOperatorItem {
	return {
		id: "item-uuid-1",
		slug: ROUTE,
		label: "Blades Medium",
		categoryId: "33333333-3333-4333-8333-333333333333",
		containerId: RACK,
		category: null,
		container: null,
		values: [],
		notes: "Training loaner",
		availability: { available: true, status: "available" },
		archivedAt: null,
	};
}

type Group = "details" | "placement" | "maintenance";
const COMMAND_OF = {
	details: "update",
	placement: "move",
	maintenance: "startMaintenance",
} as const satisfies Record<Group, ItemCommand>;

type Act =
	| { op: "type"; group: Group; value: string }
	| { op: "submit"; group: Group }
	| { op: "answer"; index: number };

type Answer = {
	group: Group;
	item: InventoryOperatorItem;
	generation: number;
	sequence: number;
};

/** The form field each group's draft edits, and the item fact behind it. */
function draftField(drafts: ItemDrafts, group: Group): string {
	if (group === "details") return drafts.fields.notes;
	if (group === "placement") return drafts.fields.containerId;
	return drafts.fields.maintenanceReason;
}
function itemFact(item: InventoryOperatorItem, group: Group): string {
	if (group === "details") return item.notes ?? "";
	if (group === "placement") return item.containerId ?? "";
	return item.availability.status;
}

type Recorder = {
	server: InventoryOperatorItem;
	cache: InventoryOperatorItem;
	drafts: ItemDrafts;
	answers: Answer[];
	/** What the operator typed into each form since its last submit. */
	typed: Partial<Record<Group, { value: string; fact: string }>>;
	wipedEdit: string | null;
	ownNotReset: string | null;
};
type App = Recorder & { actor: Actor<typeof itemWorkbenchMachine> };

type Snap = {
	pending: number;
	cacheIsServer: boolean;
	draftsOnServer: boolean;
	wipedEdit: string | null;
	ownNotReset: string | null;
	server: { notes: string; container: string; status: string };
	cache: { notes: string; container: string; status: string };
};

const facts = (item: InventoryOperatorItem) => ({
	notes: itemFact(item, "details"),
	container: itemFact(item, "placement"),
	status: itemFact(item, "maintenance"),
});

const workbench = host<App, Act, null, Snap>({
	open: () => {
		const start = initialItem();
		const rec: Recorder = {
			server: start,
			cache: start,
			drafts: itemDrafts(start),
			answers: [],
			typed: {},
			wipedEdit: null,
			ownNotReset: null,
		};
		const machine = itemWorkbenchMachine.provide({
			actions: {
				adopt: (_, { item }) => {
					rec.cache = item;
				},
				rebase: (_, { item, own }) => {
					rec.drafts = rebasedDrafts(structuredClone(rec.drafts), item, own);
				},
			},
		});
		const actor = createActor(machine, {
			input: { routeId: ROUTE, slug: undefined, search: "" },
		});
		actor.start();
		return Object.assign(rec, { actor });
	},
	act: (app, a) => {
		switch (a.op) {
			case "type": {
				const fields = app.drafts.fields;
				if (a.group === "details") fields.notes = a.value;
				else if (a.group === "placement") fields.containerId = a.value;
				else fields.maintenanceReason = a.value;
				app.typed[a.group] = {
					value: a.value,
					fact: itemFact(app.drafts.item, a.group),
				};
				break;
			}
			case "submit": {
				// Phoenix commits now, on its own current item.
				const fields = app.drafts.fields;
				const next = structuredClone(app.server);
				if (a.group === "details") next.notes = fields.notes.trim() || null;
				else if (a.group === "placement") next.containerId = fields.containerId;
				else next.availability = { available: false, status: "maintenance" };
				app.server = next;
				delete app.typed[a.group];
				app.actor.send({ type: "SUBMITTED" });
				const { generation, submitted } = app.actor.getSnapshot().context;
				app.answers.push({
					group: a.group,
					item: structuredClone(next),
					generation,
					sequence: submitted,
				});
				break;
			}
			case "answer": {
				const [answer] = app.answers.splice(a.index, 1);
				if (!answer) break;
				app.actor.send({
					type: "SETTLED",
					command: COMMAND_OF[answer.group],
					generation: answer.generation,
					sequence: answer.sequence,
					routeId: ROUTE,
					result: { ok: true, data: answer.item },
				});
				// The page now stands on the newest answer: this one, or a newer
				// one that arrived first (an older answer is never adopted).
				const base = app.cache;
				// The submitting form starts again from that item.
				const own = draftField(app.drafts, answer.group);
				const expected =
					answer.group === "maintenance" ? "" : itemFact(base, answer.group);
				// Even over what the operator typed into it while it was in flight
				// (documented: "the submitting form starts again from the answer").
				if (own !== expected)
					app.ownNotReset = `${answer.group}: ${own} != ${expected}`;
				delete app.typed[answer.group];
				// Another form's unsaved edit survives an answer that left its
				// facts alone.
				for (const group of ["details", "placement", "maintenance"] as const) {
					const typed = app.typed[group];
					if (!typed || group === answer.group) continue;
					const untouched =
						group === "maintenance" || itemFact(base, group) === typed.fact;
					if (untouched && draftField(app.drafts, group) !== typed.value)
						app.wipedEdit = `${group}: typed ${typed.value}, now ${draftField(app.drafts, group)}`;
					// An answer that changed what the form edits rebases it.
					if (!untouched) {
						if (draftField(app.drafts, group) !== itemFact(base, group))
							app.wipedEdit = `${group}: kept ${draftField(app.drafts, group)} over the answer's ${itemFact(base, group)}`;
						delete app.typed[group];
					}
				}
				break;
			}
		}
		return null;
	},
	observe: (app) => ({
		pending: app.answers.length,
		cacheIsServer:
			JSON.stringify(facts(app.cache)) === JSON.stringify(facts(app.server)),
		draftsOnServer:
			JSON.stringify(facts(app.drafts.item)) ===
			JSON.stringify(facts(app.server)),
		wipedEdit: app.wipedEdit,
		ownNotReset: app.ownNotReset,
		server: facts(app.server),
		cache: facts(app.cache),
	}),
	close: (app) => {
		app.actor.stop();
	},
});

export default test<
	Act,
	Record<string, never>,
	{ workbench: typeof workbench }
>({
	id: "item-workbench-answers",
	maxSteps: 10,
	allowPending: true,
	hosts: { workbench },
	state: () => ({}),
	choices(w): Choice<Act>[] {
		const pending = w.snapshots.workbench?.pending ?? 0;
		const list: Choice<Act>[] = [
			choice<Act>({ op: "type", group: "details", value: "Needs oil" }),
			choice<Act>({ op: "type", group: "details", value: "Bent tip" }),
			choice<Act>({ op: "type", group: "placement", value: CUPBOARD }),
			choice<Act>({ op: "type", group: "placement", value: RACK }),
			choice<Act>({ op: "type", group: "placement", value: LOCKER }),
			choice<Act>({ op: "type", group: "maintenance", value: "Rust" }),
			choice<Act>({ op: "submit", group: "details" }, 2),
			choice<Act>({ op: "submit", group: "placement" }, 2),
			choice<Act>({ op: "submit", group: "maintenance" }),
		];
		for (let index = 0; index < pending; index++)
			list.push(choice<Act>({ op: "answer", index }, 3));
		return list;
	},
	act(w, a) {
		w.hosts.workbench.send(a);
	},
	check(w) {
		const s = w.snapshots.workbench;
		expect(s.wipedEdit, "unsaved-edit-rebases-correctly").toEqual(null);
		expect(s.ownNotReset, "own-form-starts-from-answer").toEqual(null);
		if (s.pending === 0) {
			// Every answer arrived, in any order: the show read and the drafts'
			// base stand on Phoenix's item, never on an older answer that
			// arrived last (each submission is stamped with a sequence).
			assert(
				s.cacheIsServer,
				"show-read-settles-on-phoenix",
				`cache ${JSON.stringify(s.cache)} server ${JSON.stringify(s.server)}`,
			);
			assert(s.draftsOnServer, "drafts-settle-on-phoenix", JSON.stringify(s));
		}
	},
});
