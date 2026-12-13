import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { TrainingAnnouncement } from "@dhc/api-client";
import { expect } from "vitest";
import { applyLifecycle, type LifecycleCommand } from "./optimistic.js";

function row(id: string, enabled: boolean, retired: boolean) {
	return {
		id,
		kind: "roll_call",
		weekday: 4,
		oneOffDate: null,
		postTime: "10:00:00",
		title: "Roll call",
		message: "Who is coming?",
		mentionEveryone: true,
		enabled,
		retired,
		firstAttemptedAt: null,
		createdAt: "2026-09-01T10:00:00Z",
		updatedAt: "2026-09-01T10:00:00Z",
	} satisfies TrainingAnnouncement;
}

const rows = gen
	.uniqueArray(gen.constantFrom("a", "b", "c", "d"), { maxLength: 4 })
	.map((ids) => ids.map((id, i) => row(id, i % 2 === 0, i === 3)));

propTest(
	"a lifecycle command changes only the targeted row, never mutates, and keeps order",
	property(
		rows,
		gen.constantFrom("a", "b", "z"),
		gen.constantFrom<LifecycleCommand>("disable", "enable", "retire", "delete"),
		gen.bool(),
		(before, id, command, includeRetired) => {
			const snapshot = structuredClone(before);
			const after = applyLifecycle(before, id, command, includeRetired);
			expect(before, "not mutated").toEqual(snapshot);
			const others = (list: TrainingAnnouncement[]) =>
				list.filter((r) => r.id !== id);
			expect(others(after), "others untouched").toEqual(others(before));
			const target = after.find((r) => r.id === id);
			const existed = before.some((r) => r.id === id);
			switch (command) {
				case "delete":
					expect(target).toBeUndefined();
					break;
				case "retire":
					if (includeRetired && existed) expect(target?.retired).toBe(true);
					else expect(target).toBeUndefined();
					break;
				default:
					if (existed) expect(target?.enabled).toBe(command === "enable");
			}
		},
	),
);
