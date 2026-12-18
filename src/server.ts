/**
 * Server entry. Same request handling as TanStack Start's default entry,
 * wrapped with Sentry, and starts the background health check runner when
 * the server starts.
 */
import { wrapFetchWithSentry } from "@sentry/tanstackstart-react"
import handler, { createServerEntry } from "@tanstack/react-start/server-entry"
import { getServerEnv } from "@/env/server"
import { initServerSentry } from "@/lib/sentry/server-init"
import { startHealthRunner } from "@/lib/server/health-runner.server"

// In production instrument.server.mjs has already started Sentry, so this
// is a no-op there. In `npm run dev` nothing loads that file, so this does.
initServerSentry()

if (getServerEnv().HEALTH_RUNNER_ENABLED) {
    startHealthRunner()
}

export default createServerEntry(
    wrapFetchWithSentry({
        fetch(request, opts) {
            return handler.fetch(request, opts)
        }
    })
)
