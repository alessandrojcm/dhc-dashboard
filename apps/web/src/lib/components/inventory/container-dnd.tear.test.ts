import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	type ContainerSnapshot,
	decideContainerDrop,
} from "./container-dnd.js";

// A storage map: container i's parent is an earlier container (or the
// root), so every generated map is a forest, as Phoenix keeps it.
const storageMap = gen
	.array(gen.tuple(gen.int({ min: -1, max: 6 }), gen.bool()), {
		minLength: 1,
		maxLength: 7,
	})
	.map((rows): ContainerSnapshot[] =>
		rows.map(([parent, archived], i) => ({
			id: `c${i}`,
			parentContainerId: parent >= 0 && parent < i ? `c${parent}` : null,
			archivedAt: archived && i % 3 === 0 ? "2026-01-01T00:00:00Z" : null,
		})),
	);
const id = gen.int({ min: 0, max: 7 }).map((i) => `c${i}`);
const target = gen.option(id).map((t) => t ?? null);

function hasCycle(containers: ContainerSnapshot[]): boolean {
	return containers.some((start) => {
		const seen = new Set<string>();
		let current: string | null = start.id;
		while (current) {
			if (seen.has(current)) return true;
			seen.add(current);
			current =
				containers.find((c) => c.id === current)?.parentContainerId ?? null;
		}
		return false;
	});
}

propTest(
	"a drop decideContainerDrop allows keeps the storage map a forest under a live parent",
	property(storageMap, id, target, (containers, draggedId, targetId, cx) => {
		const outcome = decideContainerDrop({ draggedId, targetId, containers });
		cx.collect(outcome.kind);
		if (outcome.kind !== "move") return;
		const moved = containers.map((c) =>
			c.id === draggedId ? { ...c, parentContainerId: outcome.parentId } : c,
		);
		expect(hasCycle(moved), "no-cycle").toBe(false);
		const dragged = containers.find((c) => c.id === draggedId);
		expect(dragged?.archivedAt ?? null, "dragged-live").toBeNull();
		expect(dragged?.parentContainerId, "actually-moves").not.toBe(targetId);
		if (targetId !== null) {
			const parent = containers.find((c) => c.id === targetId);
			expect(parent, "target-known").toBeDefined();
			expect(parent?.archivedAt ?? null, "target-live").toBeNull();
		}
	}),
);
