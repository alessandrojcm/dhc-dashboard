import { sentrySvelteKit } from "@sentry/sveltekit/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import mkcert from "vite-plugin-mkcert";
import { playwright } from "@vitest/browser-playwright";
import adapter from "@sveltejs/adapter-cloudflare";
import { cloudflareCreateRequire } from "./tools/cloudflare-create-require.js";
import { intakeSafeLogger } from "./tools/intake-safe-logger.js";

export default defineConfig(({ command }) => ({
	customLogger: intakeSafeLogger(),
	envDir: "../..",
	assetsInclude: ["src/assets/**/*"],
	plugins: [
		cloudflareCreateRequire(),
		// Instrumentation only. Its own upload step waits for a server build
		// flagged `build.ssr`, which SvelteKit 3's single app build never sets,
		// so it uploads and deletes nothing; `sentryVitePlugin` below does both.
		sentrySvelteKit({
			debug: command === "serve",
			autoUploadSourceMaps: false,
			adapter: "cloudflare",
		}),
		sveltekit({
			// Under Vitest every project starts a dev server, and each would start
			// a `workerd` process of which the adapter only stops the last; the
			// orphans kept the test run from exiting.
			adapter: process.env.VITEST ? undefined : adapter(),
			// Same directory as Vite's `envDir`: SvelteKit 3 loads and validates
			// `src/env.ts` variables from its own `env.dir`, not from `envDir`.
			env: {
				dir: "../..",
			},
			compilerOptions: {
				experimental: {
					async: true,
				},
			},
			experimental: {
				remoteFunctions: true,
			},
			tracing: {
				server: true,
			},
		}),
		enhancedImages(),
		tailwindcss(),
		sentryVitePlugin({
			org: "dublin-hema-club",
			project: "dhc-dashboard",
			authToken: process.env.SENTRY_AUTH_TOKEN,
			sourcemaps: {
				// Runs after each environment's upload, and also without a token:
				// the adapter then has no client map to copy into the public
				// assets. Server maps stay for wrangler's `upload_source_maps`.
				filesToDeleteAfterUpload: ["./.svelte-kit/output/client/**/*.map"],
			},
		}),
		...(process.env.E2E_SERVER === "true" ? [] : [mkcert()]),
	],
	build: {
		rolldownOptions: {
			external: ["cloudflare:workers"],
		},
		sourcemap: true,
	},
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: "unit",
					include: [
						"src/**/*.{test,spec}.{js,ts}",
						"tools/**/*.test.ts",
						"../../tools/oxlint/**/*.test.ts",
					],
					exclude: ["src/**/*.browser.{test,spec}.{js,ts}"],
				},
			},
			{
				extends: true,
				test: {
					name: "browser",
					include: ["src/**/*.browser.{test,spec}.{js,ts}"],
					setupFiles: [
						"vitest-browser-svelte",
						"./src/vitest-browser-setup.ts",
					],
					browser: {
						enabled: true,
						headless: true,
						provider: playwright(),
						instances: [{ browser: "chromium" }],
					},
				},
			},
		],
	},
	server: {
		host: "127.0.0.1",
		watch: {
			ignored: ["**/supabase/**"],
		},
	},
}));
