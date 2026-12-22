import type { Component, ComponentProps } from "svelte";
import { render } from "vitest-browser-svelte";
import Wrapper from "./with-query-client.test-wrapper.svelte";

/**
 * Renders a component with a query client and the toaster around it. The
 * returned `setProps` replaces the component's props, as a navigation does.
 */
export async function renderWithQueryClient<
	Props extends ComponentProps<Component>,
>(component: Component<Props>, props: Props) {
	const screen = await render(Wrapper, {
		props: {
			// SAFETY: this signature ties `component` to `props`, and the wrapper
			// only spreads one into the other.
			component: component as Component,
			componentProps: props,
		},
	});
	return Object.assign(screen, {
		setProps: (next: Props) => screen.rerender({ componentProps: next }),
	});
}
