/**
 * Session Replay, in a module of its own so that only the dynamic import in
 * `deferred.ts` reaches it. Importing `@sentry/sveltekit` dynamically instead
 * would put the whole SDK in the lazy chunk's module graph.
 */
export { replayIntegration } from "@sentry/sveltekit";
