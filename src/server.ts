/**
 * Server entry. Same request handling as TanStack Start's default entry, and
 * starts the background health check runner when the server starts.
 */
import handler, { createServerEntry } from "@tanstack/react-start/server-entry"
import { getServerEnv } from "@/env/server"
import { startHealthRunner } from "@/lib/server/health-runner.server"

if (getServerEnv().HEALTH_RUNNER_ENABLED) {
    startHealthRunner()
}

export default createServerEntry({
    fetch(request) {
        return handler.fetch(request)
    }
})
