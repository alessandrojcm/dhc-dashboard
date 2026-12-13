/**
 * Lets Bun (which runs `tear test` model files) resolve the web app's
 * `#lib/*` subpath imports. Vite and TypeScript map `#lib/foo.js` onto
 * `src/lib/foo.ts`; Bun's own `imports` support does not rewrite the `.js`
 * extension, so it is done here. Import this module before any module that
 * uses `#lib/*`, and load those modules with a dynamic `import()`.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The slice of Bun's runtime plugin API used here; the web app does not
// depend on `@types/bun`, and this module only ever runs under Bun.
declare const Bun: {
	plugin(plugin: {
		name: string;
		setup(build: {
			onResolve(
				options: { filter: RegExp },
				resolve: (args: { path: string }) => { path: string },
			): void;
		}): void;
	}): void;
};

const libDir = fileURLToPath(new URL("..", import.meta.url));

Bun.plugin({
	name: "dhc-lib-subpath-imports",
	setup(build) {
		build.onResolve({ filter: /^#lib\// }, ({ path }) => {
			const relative = path.slice("#lib/".length);
			const ts = libDir + relative.replace(/\.js$/, ".ts");
			return { path: existsSync(ts) ? ts : libDir + relative };
		});
	},
});
