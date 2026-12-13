/**
 * Tear model of the Training Announcement sheet's save protocol (ALE-448).
 *
 * Drives the real `announcementSaveMachine` with seeded saves of a few draft
 * variants, overlapping answers to the injected writes (deferred promises the
 * test settles) and a close, and checks the rules its moduledoc promises: the
 * schedule stage runs only when the draft differs from the schedule that last
 * landed, a schedule refusal never reaches the copy stage, the copy carries
 * the draft of the save that started it, `saved` and `close` fire at most
 * once, and nothing reports after the sheet closed.
 *
 * Run: `npx tear test src/lib/training-announcements/save-machine.tear.ts`
 * (needs Bun on PATH).
 */
import type {
	TrainingAnnouncement,
	TrainingAnnouncementCopyRequest,
	TrainingAnnouncementScheduleRequest,
} from "@dhc/api-client";
import {
	assert,
	choice,
	expect,
	host,
	test,
	type Choice,
} from "@anomaly/tear/mbt";
import { createActor, fromPromise, type Actor } from "xstate";
import "../testing/bun-lib-imports.js";
import type { AnnouncementDraft, AnnouncementSave } from "./announcement.js";

const { announcementDraft, scheduleChanged } =
	await import("./announcement.js");
const { announcementSaveMachine } = await import("./save-machine.js");

const TODAY = "2026-10-01";
const ID = "11111111-1111-1111-1111-111111111111";

function row(
	overrides: Partial<TrainingAnnouncement> = {},
): TrainingAnnouncement {
	return {
		id: ID,
		kind: "roll_call",
		weekday: 4,
		oneOffDate: null,
		postTime: "10:00:00",
		title: "Roll call",
		message: "Who is coming?",
		mentionEveryone: true,
		enabled: true,
		retired: false,
		firstAttemptedAt: null,
		createdAt: "2026-09-01T10:00:00Z",
		updatedAt: "2026-09-01T10:00:00Z",
		...overrides,
	};
}

const SCHEDULES = {
	same: {},
	friday: { weekday: 5 },
	later: { postTime: "11:00" },
	oneOff: { scheduleType: "one_off", oneOffDate: "2026-10-10" },
} satisfies Record<string, Partial<AnnouncementDraft>>;
type ScheduleName = keyof typeof SCHEDULES;
const SCHEDULE_NAMES = [
	"same",
	"friday",
	"later",
	"oneOff",
] as const satisfies readonly ScheduleName[];
const COPIES = ["A", "B"] as const;
type CopyName = (typeof COPIES)[number];

function draftOf(schedule: ScheduleName, copy: CopyName): AnnouncementDraft {
	return {
		...announcementDraft(row(), TODAY),
		...SCHEDULES[schedule],
		title: `Title ${copy}`,
	};
}

type Stage = "schedule" | "copy";
type Act =
	| { op: "save"; schedule: ScheduleName; copy: CopyName }
	| { op: "answer"; stage: Stage; ok: boolean }
	| { op: "close" };

type Pending = {
	stage: Stage;
	settle: (ok: boolean) => void;
};

type Recorder = {
	pending: Pending[];
	/** The schedule Phoenix holds now: the opened row, then each landed write. */
	landed: TrainingAnnouncement;
	/** The draft of the save that most recently started a stage. */
	lastSave: AnnouncementDraft | null;
	redundantSchedule: number;
	copyAfterRefusal: number;
	wrongCopyBody: number;
	saved: number;
	/** Saves reported while Phoenix's schedule differs from the saved draft. */
	savedStale: number;
	closes: number;
	afterClose: number;
	closed: boolean;
	/** The last schedule write was refused and no new save started since. */
	scheduleRefused: boolean;
};
type App = Recorder & { actor: Actor<typeof announcementSaveMachine> };

type Snap = {
	value: unknown;
	pending: Stage[];
	saved: number;
	closes: number;
	afterClose: number;
	redundantSchedule: number;
	copyAfterRefusal: number;
	wrongCopyBody: number;
	savedStale: number;
	done: boolean;
};

const sheet = host<App, Act, null, Snap>({
	open: () => {
		const rec: Recorder = {
			pending: [],
			landed: row(),
			lastSave: null,
			redundantSchedule: 0,
			copyAfterRefusal: 0,
			wrongCopyBody: 0,
			saved: 0,
			savedStale: 0,
			closes: 0,
			afterClose: 0,
			closed: false,
			scheduleRefused: false,
		};
		const machine = announcementSaveMachine.provide({
			actors: {
				updateSchedule: fromPromise<
					AnnouncementSave,
					{ id: string; body: TrainingAnnouncementScheduleRequest }
				>(({ input }) => {
					const draft = rec.lastSave;
					if (draft && !scheduleChanged(draft, rec.landed))
						rec.redundantSchedule += 1;
					return new Promise<AnnouncementSave>((resolve, reject) => {
						rec.pending.push({
							stage: "schedule",
							settle: (ok) => {
								if (!ok) {
									rec.scheduleRefused = true;
									reject(new Error("refused"));
									return;
								}
								// Phoenix's answer: the body applied, with seconds.
								rec.landed = row({
									...rec.landed,
									weekday: input.body.weekday ?? null,
									oneOffDate: input.body.oneOffDate ?? null,
									postTime: `${input.body.postTime}:00`,
								});
								resolve({ announcement: rec.landed, warnings: [] });
							},
						});
					});
				}),
				updateCopy: fromPromise<
					TrainingAnnouncement,
					{ id: string; body: TrainingAnnouncementCopyRequest }
				>(({ input }) => {
					if (rec.scheduleRefused) rec.copyAfterRefusal += 1;
					if (input.body.title !== rec.lastSave?.title || input.id !== ID)
						rec.wrongCopyBody += 1;
					return new Promise<TrainingAnnouncement>((resolve, reject) => {
						rec.pending.push({
							stage: "copy",
							settle: (ok) => {
								if (ok) resolve(row({ ...rec.landed, ...input.body }));
								else reject(new Error("refused"));
							},
						});
					});
				}),
			},
			actions: {
				saved: () => {
					rec.saved += 1;
					if (rec.lastSave && scheduleChanged(rec.lastSave, rec.landed))
						rec.savedStale += 1;
					if (rec.closed) rec.afterClose += 1;
				},
				close: () => {
					rec.closes += 1;
				},
			},
		});
		const actor = createActor(machine, { input: { announcement: row() } });
		actor.start();
		return Object.assign(rec, { actor });
	},
	act: async (app, a) => {
		switch (a.op) {
			case "save": {
				const draft = draftOf(a.schedule, a.copy);
				const before = app.actor.getSnapshot();
				const resting = !before.hasTag("saving") && before.status === "active";
				if (resting) {
					app.lastSave = draft;
					app.scheduleRefused = false;
				}
				app.actor.send({ type: "SAVE", draft });
				break;
			}
			case "answer": {
				const index = app.pending.findIndex((p) => p.stage === a.stage);
				if (index === -1) break;
				const [next] = app.pending.splice(index, 1);
				next.settle(a.ok);
				break;
			}
			case "close":
				app.closed = true;
				app.actor.send({ type: "CLOSE" });
				break;
		}
		await new Promise((r) => setTimeout(r, 0));
		return null;
	},
	observe: (app) => {
		const snapshot = app.actor.getSnapshot();
		return {
			value: snapshot.value,
			pending: app.pending.map((p) => p.stage),
			saved: app.saved,
			closes: app.closes,
			afterClose: app.afterClose,
			redundantSchedule: app.redundantSchedule,
			copyAfterRefusal: app.copyAfterRefusal,
			wrongCopyBody: app.wrongCopyBody,
			savedStale: app.savedStale,
			done: snapshot.status === "done",
		};
	},
	close: (app) => {
		app.actor.stop();
	},
});

type State = { saves: number };

export default test<Act, State, { sheet: typeof sheet }>({
	id: "announcement-save",
	maxSteps: 12,
	concurrency: 2,
	allowPending: true,
	hosts: { sheet },
	state: () => ({ saves: 0 }),
	choices(w): Choice<Act>[] {
		const pending = w.snapshots.sheet?.pending ?? [];
		const list: Choice<Act>[] = [choice<Act>({ op: "close" }, 1)];
		for (const schedule of SCHEDULE_NAMES) {
			for (const copy of COPIES) {
				list.push(choice<Act>({ op: "save", schedule, copy }));
			}
		}
		for (const stage of ["schedule", "copy"] as const) {
			if (pending.includes(stage)) {
				list.push(choice<Act>({ op: "answer", stage, ok: true }, 4));
				list.push(choice<Act>({ op: "answer", stage, ok: false }, 3));
			}
		}
		return list;
	},
	act(w, a) {
		if (a.op === "save") w.state.saves += 1;
		w.hosts.sheet.send(a);
	},
	check(w) {
		const s = w.snapshots.sheet;
		expect(s.redundantSchedule, "schedule-only-when-changed").toEqual(0);
		expect(s.copyAfterRefusal, "schedule-refusal-never-reaches-copy").toEqual(
			0,
		);
		expect(s.wrongCopyBody, "copy-carries-the-save-draft").toEqual(0);
		expect(s.savedStale, "saved-schedule-landed").toEqual(0);
		expect(s.afterClose, "nothing-reports-after-close").toEqual(0);
		assert(s.saved <= 1, "saved-once", `${s.saved} saved reports`);
		assert(s.closes <= 1, "close-once", `${s.closes} closes`);
		assert(
			s.pending.length <= 1 || s.done,
			"one-write-at-a-time",
			JSON.stringify(s.pending),
		);
		if (s.saved === 1) expect(s.closes, "saved-closes").toEqual(1);
		if (s.done) expect(s.closes, "done-closes").toEqual(1);
	},
});
