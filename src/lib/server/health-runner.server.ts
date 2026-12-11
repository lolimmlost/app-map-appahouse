/**
 * Runs health checks on the server, so uptime history, alerts and status
 * pages keep working when nobody has the dashboard open.
 *
 * Every 10 seconds it checks each enabled app whose cached result has
 * expired, so each app is checked about once per its TTL. A tick holds a
 * Postgres advisory lock, so if a second instance runs it skips the tick
 * instead of checking the same apps again. Checks run a few at a time and
 * outside any transaction.
 */
import {
    type AppForHealthCheck,
    healthCheckUrlFor,
    runAppHealthCheck
} from "./health-check-core.server"
import { serverLogger } from "./logger"
import { onShutdown } from "./shutdown"

const log = serverLogger.child({ module: "health-runner" })

const TICK_MS = 10_000
const CONCURRENCY = 5
// Arbitrary key that only this runner uses for pg_try_advisory_lock
const LOCK_KEY = 51_000_051

let timer: ReturnType<typeof setInterval> | null = null
let currentTick: Promise<unknown> | null = null
let stopping = false

/** Start the runner once per process. */
export function startHealthRunner(): void {
    if (timer) return
    stopping = false
    timer = setInterval(() => {
        if (currentTick) return
        currentTick = runHealthTick()
            .catch((error) => log.logError(error, "Health check tick failed"))
            .finally(() => {
                currentTick = null
            })
    }, TICK_MS)
    timer.unref?.()
    // Registered before the database module loads, so on shutdown the runner
    // stops before the pool closes.
    onShutdown(stopHealthRunner)
    log.info("Health check runner started", { tickSeconds: TICK_MS / 1000 })
}

/** Stop scheduling checks and wait for the current tick to finish. */
export async function stopHealthRunner(): Promise<void> {
    stopping = true
    if (timer) clearInterval(timer)
    timer = null
    if (currentTick) await currentTick
}

/** Enabled apps with a URL whose cached result is missing or expired. */
export async function findDueApps(
    now: Date = new Date()
): Promise<AppForHealthCheck[]> {
    const { getDb } = await import("./get-db")
    const { and, eq, isNull, lte, or } = await import("drizzle-orm")
    const { apps } = await import("@/database/schema/apps")
    const { healthCache } = await import("@/database/schema/health-cache")

    const db = await getDb()
    const rows = await db
        .select({
            id: apps.id,
            userId: apps.userId,
            healthCheckUrl: apps.healthCheckUrl,
            localUrl: apps.localUrl,
            remoteUrl: apps.remoteUrl,
            healthCheckType: apps.healthCheckType,
            healthCheckTTL: apps.healthCheckTTL
        })
        .from(apps)
        .leftJoin(
            healthCache,
            and(
                eq(healthCache.appId, apps.id),
                eq(healthCache.userId, apps.userId)
            )
        )
        .where(
            and(
                eq(apps.healthCheckEnabled, true),
                or(
                    isNull(healthCache.expiresAt),
                    lte(healthCache.expiresAt, now)
                )
            )
        )

    const due = new Map<string, AppForHealthCheck>()
    for (const row of rows) {
        if (healthCheckUrlFor(row)) due.set(row.id, row)
    }
    return [...due.values()]
}

/**
 * Run one tick: take the lock, check every due app, release the lock.
 * Returns how many apps were checked (0 when another instance holds the lock).
 */
export async function runHealthTick(): Promise<number> {
    const { getDbModule } = await import("./get-db")
    const { pool } = await getDbModule()

    const client = await pool.connect()
    try {
        const { rows } = await client.query<{ locked: boolean }>(
            "SELECT pg_try_advisory_lock($1) AS locked",
            [LOCK_KEY]
        )
        if (!rows[0]?.locked) return 0
        try {
            const due = await findDueApps()
            let checked = 0
            const queue = [...due]
            const worker = async () => {
                while (!stopping) {
                    const app = queue.shift()
                    if (!app) return
                    try {
                        await runAppHealthCheck(app)
                        checked++
                    } catch (error) {
                        log.logError(error, "Health check failed", {
                            appId: app.id
                        })
                    }
                }
            }
            await Promise.all(
                Array.from(
                    { length: Math.min(CONCURRENCY, queue.length) },
                    worker
                )
            )
            return checked
        } finally {
            await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY])
        }
    } finally {
        client.release()
    }
}
