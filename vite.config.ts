// import { cloudflare } from "@cloudflare/vite-plugin"
import { sentryTanstackStart } from "@sentry/tanstackstart-react/vite"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig } from "vite"
import { envOnlyMacros } from "vite-env-only"
import devtoolsJson from "vite-plugin-devtools-json"
import viteTsConfigPaths from "vite-tsconfig-paths"
import { parseSentryEnv } from "./src/env/server"

/** Build-time Sentry settings (all optional; see .env.example). */
const sentryEnv = parseSentryEnv(process.env)

/**
 * Server-function modules. They are named *.server.ts here, and client code
 * imports them: the Start compiler swaps their handlers for RPC calls in the
 * client build. TanStack Start's import protection blocks every *.server.*
 * file in the client build by default, so these are excluded from that rule.
 * Server-only helpers (db, secret-box, http-client, ...) stay protected.
 * New server-function files should be named *.functions.ts instead of being
 * added here.
 */
const SERVER_FUNCTION_MODULES = [
    "alerts",
    "analytics",
    "api-keys",
    "app-dependencies",
    "apps",
    "categories",
    "discovery",
    "health",
    "health-cache",
    "integrations",
    "link-groups",
    "saved-views",
    "searxng",
    "sharing",
    "status-pages",
    "system-stats",
    "tags",
    "user-settings",
    "widget-proxy",
    "widgets"
]

const config = defineConfig({
    plugins: [
        envOnlyMacros(),
        viteTsConfigPaths({
            projects: ["./tsconfig.json"]
        }),
        tailwindcss(),
        tanstackStart({
            importProtection: {
                client: {
                    excludeFiles: [
                        "**/node_modules/**",
                        `**/src/lib/server/{${SERVER_FUNCTION_MODULES.join(",")}}.server.ts`
                    ]
                }
            }
        }),
        nitro({
            preset: "node-server",
            // pg loads pg-types (and its other deps) with a runtime require()
            // that the bundle can't resolve: the image has no node_modules.
            // Tracing pg keeps it out of the bundle and copies it, with its
            // dependencies, into .output/server/node_modules.
            traceDeps: ["pg"],
            plugins: [
                "./server/plugins/shutdown.ts",
                "./server/plugins/startup.ts"
            ]
        }),
        viteReact(),
        devtoolsJson(),
        // Must stay last. Bundles instrument.server.mjs into the Nitro build
        // and uploads source maps when SENTRY_AUTH_TOKEN is set (maps are
        // deleted after upload, never served). Without the token the build
        // works the same and uploads nothing.
        sentryTanstackStart({
            org: sentryEnv.SENTRY_ORG,
            project: sentryEnv.SENTRY_PROJECT,
            authToken: sentryEnv.SENTRY_AUTH_TOKEN,
            // Release = the commit Coolify builds. Without SOURCE_COMMIT
            // there is no release (no fallback to the local git commit).
            release: sentryEnv.SOURCE_COMMIT
                ? { name: sentryEnv.SOURCE_COMMIT }
                : { inject: false, create: false, finalize: false }
        })
    ],
    build: {
        rolldownOptions: {
            // Prevent the bundler from failing on Node.js built-in SSR imports
            // that leak into the client bundle via @tanstack/router-core
            // A RegExp, not a function: Nitro merges its own externals into an
            // array, and Rolldown rejects a function inside an array.
            external: [/^node:/]
        }
    },
    server: {
        host: true,
        port: 4175,
        allowedHosts: ["dev5.appahouse.com", "localhost"]
    }
})

export default config
