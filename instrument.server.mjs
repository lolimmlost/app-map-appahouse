// Starts Sentry on the server. The Sentry Vite plugin bundles this file into
// the Nitro build and runs it when the production server starts, before the
// app's own Nitro plugins. Without SENTRY_DSN it does nothing.
import { initServerSentry } from "./src/lib/sentry/server-init.ts"

initServerSentry(process.env)
