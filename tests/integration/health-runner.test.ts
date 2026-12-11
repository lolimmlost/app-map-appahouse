/**
 * Checks that the server-side runner checks due apps and stores the result,
 * and that concurrent checks of one app share one request.
 *
 * Needs a throwaway Postgres with the schema pushed and at least one user.
 * It is skipped unless TEST_DATABASE_URL is set:
 *   TEST_DATABASE_URL=postgres://... npx vitest run tests/integration
 */
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)("server-side health checks", () => {
    let server: Server
    let hits = 0
    let target = ""
    const cleanups: Array<() => Promise<void>> = []

    beforeAll(async () => {
        process.env.DATABASE_URL = url
        server = createServer((_req, res) => {
            hits++
            // Slow enough that concurrent checks overlap
            setTimeout(() => res.end("ok"), 200)
        })
        await new Promise<void>((resolve) =>
            server.listen(0, "127.0.0.1", resolve)
        )
        target = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    })

    afterAll(async () => {
        for (const cleanup of cleanups.reverse()) await cleanup()
        await new Promise((resolve) => server.close(resolve))
        const { pool } = await import("@/database/db.server")
        await pool.end()
    })

    async function makeApp(values: Record<string, unknown>) {
        const { eq } = await import("drizzle-orm")
        const { db } = await import("@/database/db.server")
        const schema = await import("@/database/schema")
        const [user] = await db.select().from(schema.users).limit(1)
        expect(user, "the test database needs one user").toBeDefined()
        const [app] = await db
            .insert(schema.apps)
            .values({
                name: `runner-test-${Date.now()}-${Math.random()}`,
                userId: user.id,
                healthCheckEnabled: true,
                healthCheckTTL: 60,
                ...values
            })
            .returning()
        cleanups.push(async () => {
            await db.delete(schema.apps).where(eq(schema.apps.id, app.id))
        })
        return app
    }

    it("checks due apps once per TTL and stores the result", async () => {
        const { eq } = await import("drizzle-orm")
        const { db } = await import("@/database/db.server")
        const schema = await import("@/database/schema")
        const { findDueApps, runHealthTick } = await import(
            "@/lib/server/health-runner.server"
        )

        const app = await makeApp({ localUrl: target })
        const disabled = await makeApp({
            localUrl: target,
            healthCheckEnabled: false
        })
        const noUrl = await makeApp({})

        const dueIds = (await findDueApps()).map((a) => a.id)
        expect(dueIds).toContain(app.id)
        expect(dueIds).not.toContain(disabled.id)
        expect(dueIds).not.toContain(noUrl.id)

        hits = 0
        expect(await runHealthTick()).toBeGreaterThanOrEqual(1)
        expect(hits).toBeGreaterThanOrEqual(1)

        const [cached] = await db
            .select()
            .from(schema.healthCache)
            .where(eq(schema.healthCache.appId, app.id))
        expect(cached?.status).toBe("online")

        // Not due again until its TTL runs out
        expect((await findDueApps()).map((a) => a.id)).not.toContain(app.id)
        // Once expired, it is due again
        const later = new Date(Date.now() + 61_000)
        expect((await findDueApps(later)).map((a) => a.id)).toContain(app.id)
    })

    it("shares one request between concurrent checks of an app", async () => {
        const { runAppHealthCheck } = await import(
            "@/lib/server/health-check-core.server"
        )
        const app = await makeApp({ localUrl: target })

        hits = 0
        const [a, b, c] = await Promise.all([
            runAppHealthCheck(app),
            runAppHealthCheck(app),
            runAppHealthCheck(app)
        ])
        expect(hits).toBe(1)
        expect(a).toBe(b)
        expect(b).toBe(c)
        expect(a.status).toBe("online")
    })

    it("skips the tick when another instance holds the lock", async () => {
        const { pool } = await import("@/database/db.server")
        const { runHealthTick } = await import(
            "@/lib/server/health-runner.server"
        )
        await makeApp({ localUrl: target })

        const other = await pool.connect()
        try {
            await other.query("SELECT pg_advisory_lock($1)", [51_000_051])
            expect(await runHealthTick()).toBe(0)
        } finally {
            await other.query("SELECT pg_advisory_unlock($1)", [51_000_051])
            other.release()
        }
    })
})
