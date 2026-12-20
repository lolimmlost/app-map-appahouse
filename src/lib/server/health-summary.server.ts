/**
 * Compact health summary for small clients (the iOS Home Screen widget).
 *
 * One cheap call that answers "how many of my monitored apps are up, which are
 * down, and how fresh is that?" without shipping every app row. Pure function:
 * the v1 route loads the rows and passes them in, so this is unit-testable
 * without a database.
 */

export type HealthStatusValue = "online" | "offline" | "unknown"

export type SummaryAppRow = {
    id: string
    name: string
    healthCheckEnabled: boolean | null
}

export type SummaryCacheRow = {
    appId: string
    status: HealthStatusValue
    lastChecked: Date | null
    error: string | null
}

export type HealthSummaryDownApp = {
    id: string
    name: string
    lastChecked: string | null
    error: string | null
}

export type HealthSummary = {
    /** Apps with health checks enabled. Apps without checks are not counted. */
    monitored: number
    up: number
    down: number
    /** Monitored apps with no result yet, or whose last result was "unknown". */
    unknown: number
    /** Down apps, sorted by name, capped at `downLimit`. */
    downApps: HealthSummaryDownApp[]
    /** True when more apps are down than `downApps` lists. */
    downAppsTruncated: boolean
    /** Most recent check time across monitored apps (ISO), or null if none. */
    lastChecked: string | null
    /** When this summary was built (ISO). The widget shows staleness from this. */
    generatedAt: string
}

export const DEFAULT_DOWN_LIMIT = 10
export const MAX_DOWN_LIMIT = 50
/** Long error strings are cut so the payload stays small. */
export const MAX_ERROR_LENGTH = 120

/** Parse the `?limit=` query param for the down list. Bad input gets the default. */
export function parseDownLimit(raw: string | null): number {
    if (raw === null || raw.trim() === "") return DEFAULT_DOWN_LIMIT
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 0) return DEFAULT_DOWN_LIMIT
    return Math.min(n, MAX_DOWN_LIMIT)
}

function truncateError(error: string | null): string | null {
    if (!error) return null
    return error.length > MAX_ERROR_LENGTH
        ? `${error.slice(0, MAX_ERROR_LENGTH - 1)}…`
        : error
}

export function buildHealthSummary(
    apps: SummaryAppRow[],
    cached: SummaryCacheRow[],
    options: { now?: Date; downLimit?: number } = {}
): HealthSummary {
    const now = options.now ?? new Date()
    const downLimit = options.downLimit ?? DEFAULT_DOWN_LIMIT
    const byApp = new Map(cached.map((row) => [row.appId, row]))

    let up = 0
    let unknown = 0
    let latest: Date | null = null
    const down: HealthSummaryDownApp[] = []

    const monitored = apps.filter((app) => app.healthCheckEnabled === true)
    for (const app of monitored) {
        const row = byApp.get(app.id)
        if (row?.lastChecked && (!latest || row.lastChecked > latest)) {
            latest = row.lastChecked
        }
        switch (row?.status) {
            case "online":
                up++
                break
            case "offline":
                down.push({
                    id: app.id,
                    name: app.name,
                    lastChecked: row.lastChecked?.toISOString() ?? null,
                    error: truncateError(row.error)
                })
                break
            default:
                unknown++
        }
    }

    down.sort((a, b) => a.name.localeCompare(b.name))

    return {
        monitored: monitored.length,
        up,
        down: down.length,
        unknown,
        downApps: down.slice(0, downLimit),
        downAppsTruncated: down.length > downLimit,
        lastChecked: latest ? latest.toISOString() : null,
        generatedAt: now.toISOString()
    }
}
