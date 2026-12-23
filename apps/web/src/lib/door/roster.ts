/**
 * How a door view names, counts and filters the people it lists. Shared by
 * the Workshop and Beginners' Workshop doors, which keep their own read models
 * and turn each person into a `DoorEntry`; who may be checked in is Phoenix's
 * judgement, carried in by the host.
 */
export type DoorFilter = "to_arrive" | "in" | "all";

export type DoorEntry<Person> = {
	id: string;
	/** The name shown, which may be a placeholder. */
	name: string;
	/** What a search reads: only the person's own details, never a placeholder. */
	searchText: string;
	/** `In 18:45 · by Aoife Coach`, or `null` while they are still to arrive. */
	checkedIn: string | null;
	canCheckIn: boolean;
	person: Person;
};

/** The "N of M in" counter: everyone with a place, and how many are in. */
export function doorCount(entries: DoorEntry<unknown>[]) {
	const total = entries.length;
	const checkedIn = entries.filter((entry) => entry.checkedIn !== null).length;
	return { checkedIn, total, label: `${checkedIn} of ${total} in` };
}

/**
 * The people shown: a search looks through everyone (so a person already in is
 * still found); otherwise the To arrive / In / All filter.
 */
export function visibleEntries<Person>(
	entries: DoorEntry<Person>[],
	filter: DoorFilter,
	search: string,
): DoorEntry<Person>[] {
	const query = search.trim().toLocaleLowerCase();
	if (query) {
		return entries.filter((entry) =>
			entry.searchText.toLocaleLowerCase().includes(query),
		);
	}
	if (filter === "all") return entries;
	return entries.filter(
		(entry) => (entry.checkedIn !== null) === (filter === "in"),
	);
}
