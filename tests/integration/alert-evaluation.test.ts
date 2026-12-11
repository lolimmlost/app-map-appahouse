/**
 * Checks that storing a health result runs the user's alert rules.
 *
 * Needs a throwaway Postgres with the schema pushed and at least one user.
 * It is skipped unless TEST_DATABASE_URL is set, so CI's unit run ignores it:
 *   TEST_DATABASE_URL=postgres://... npx vitest run tests/integration
 */
import { afterAll, describe, expect, it } from "vitest"

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)("alert evaluation after a health check", () => {
    let cleanup: (() => Promise<void>) | undefined

    afterAll(async () => {
        await cleanup?.()
    })

    it("records an alert when an app goes from online to offline", async () => {
        process.env.DATABASE_URL = url
        const { eq } = await import("drizzle-orm")
        const { db, pool } = await import("@/database/db.server")
        const schema = await import("@/database/schema")
        const { cacheHealthResult } = await import(
            "@/lib/server/health-cache.server"
        )

        const [user] = await db.select().from(schema.users).limit(1)
        expect(user, "the test database needs one user").toBeDefined()

        const [app] = await db
            .insert(schema.apps)
            .values({
                name: `alert-test-${Date.now()}`,
                userId: user.id,
                remoteUrl: "https://example.test"
            })
            .returning()
        const [rule] = await db
            .insert(schema.alertRules)
            .values({
                userId: user.id,
                name: "App down",
                triggerType: "status_change",
                appId: app.id,
                channels: { inApp: true }
            })
            .returning()
        cleanup = async () => {
            await db.delete(schema.apps).where(eq(schema.apps.id, app.id))
            await db
                .delete(schema.alertRules)
                .where(eq(schema.alertRules.id, rule.id))
            await pool.end()
        }

        const result = (status: "online" | "offline") => ({
            appId: app.id,
            status,
            lastChecked: new Date().toISOString()
        })
        const historyFor = () =>
            db
                .select()
                .from(schema.alertHistory)
                .where(eq(schema.alertHistory.alertRuleId, rule.id))

        await cacheHealthResult(app.id, user.id, result("online"))
        await expect.poll(historyFor, { timeout: 1000 }).toHaveLength(0)

        await cacheHealthResult(app.id, user.id, result("offline"))
        await expect
            .poll(async () => (await historyFor()).length, { timeout: 5000 })
            .toBe(1)

        const [entry] = await historyFor()
        expect(entry.message).toBe("Status changed from online to offline")
    })
})
