// @ts-expect-error SvelteKit does not export or type its client page state.
import { update_page } from "../../../node_modules/@sveltejs/kit/src/runtime/app/state/client.svelte.js";

/** Sets `page.params` as a navigation would; no route runs in a browser test. */
export function setPageParams(params: Record<string, string>): void {
	update_page({ params });
}
