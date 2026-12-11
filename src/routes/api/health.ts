/**
 * GET /api/health
 *
 * For Docker, Coolify and uptime monitors. No sign-in needed. Returns 200
 * when the app can reach its database and 503 when it can't. It never
 * includes error text, since anyone who can reach the URL can call it.
 */

import { createFileRoute } from "@tanstack/react-router"
import { APP_VERSION } from "@/lib/version"

export const Route = createFileRoute("/api/health")({
    server: {
        handlers: {
            GET: async () => {
                const { checkDatabaseConnection } = await import(
                    "@/database/db.server"
                )
                const db = await checkDatabaseConnection()
                const body = {
                    status: db.connected ? "ok" : "unavailable",
                    version: APP_VERSION,
                    timestamp: new Date().toISOString(),
                    checks: {
                        database: db.connected
                            ? { status: "ok", latencyMs: db.latency }
                            : { status: "unavailable" }
                    }
                }
                return new Response(JSON.stringify(body), {
                    status: db.connected ? 200 : 503,
                    headers: {
                        "Content-Type": "application/json",
                        "Cache-Control": "no-store"
                    }
                })
            }
        }
    }
})
