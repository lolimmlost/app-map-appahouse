/**
 * Runs one app's health check and stores the result.
 *
 * Shared by the dashboard's server functions and the background runner
 * (health-runner.server.ts). Calls for an app whose check is already running
 * get that check's result, so two open tabs and the runner never check the
 * same app twice at once.
 */
import type { HealthCheckResult } from "./health.server"
import { performHealthCheck as httpClientHealthCheck } from "./http-client.server"
import { serverLogger } from "./logger"

const log = serverLogger.child({ module: "health-check" })

// Default request timeout for health checks
const DEFAULT_HEALTH_CHECK_TIMEOUT = 5000

// Local type to avoid importing from schema, which pulls in drizzle-orm/pg-core
export type AppForHealthCheck = {
    id: string
    userId: string
    healthCheckUrl: string | null
    localUrl: string | null
    remoteUrl: string | null
    healthCheckType: string | null
    healthCheckTTL: number | null
}

/** The URL a check goes to, or null when the app has none. */
export function healthCheckUrlFor(
    app: Pick<AppForHealthCheck, "healthCheckUrl" | "localUrl" | "remoteUrl">
): string | null {
    return app.healthCheckUrl || app.localUrl || app.remoteUrl || null
}

// Perform the actual check through the shared HttpClient
export async function performHealthCheck(
    app: AppForHealthCheck
): Promise<{ online: boolean; responseTime?: number; error?: string }> {
    const checkUrl = healthCheckUrlFor(app)

    if (!checkUrl) {
        return { online: false, error: "No URL configured for health check" }
    }

    if (app.healthCheckType === "uptime_kuma") {
        return {
            online: false,
            error: "Uptime Kuma integration not configured"
        }
    }

    // TCP checks use the same HTTP logic (connect with an HTTP HEAD)
    return httpClientHealthCheck(checkUrl, {
        timeout: DEFAULT_HEALTH_CHECK_TIMEOUT,
        method: "HEAD"
    })
}

const inFlight = new Map<string, Promise<HealthCheckResult>>()

/**
 * Check an app, cache the result (which also runs its alert rules) and
 * record it for analytics. Concurrent calls for one app share one check.
 */
export function runAppHealthCheck(
    app: AppForHealthCheck
): Promise<HealthCheckResult> {
    const running = inFlight.get(app.id)
    if (running) return running
    const check = checkAndStore(app).finally(() => inFlight.delete(app.id))
    inFlight.set(app.id, check)
    return check
}

async function checkAndStore(
    app: AppForHealthCheck
): Promise<HealthCheckResult> {
    const { cacheHealthResult, DEFAULT_TTL } = await import(
        "./health-cache.server"
    )
    const { recordHealthCheck } = await import("./analytics.server")

    let result: HealthCheckResult
    try {
        const check = await performHealthCheck(app)
        result = {
            appId: app.id,
            status: check.online ? "online" : "offline",
            responseTime: check.responseTime,
            lastChecked: new Date().toISOString(),
            error: check.error,
            cached: false
        }
    } catch (error) {
        result = {
            appId: app.id,
            status: "offline",
            lastChecked: new Date().toISOString(),
            error: error instanceof Error ? error.message : "Unknown error",
            cached: false
        }
    }

    await cacheHealthResult(
        app.id,
        app.userId,
        result,
        app.healthCheckTTL ?? DEFAULT_TTL
    )

    recordHealthCheck(
        app.id,
        app.userId,
        result.status as "online" | "offline" | "unknown",
        result.responseTime,
        result.error
    ).catch((error) =>
        log.logError(error, "Failed to record health check for analytics")
    )

    return result
}
