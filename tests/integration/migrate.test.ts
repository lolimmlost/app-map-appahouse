/**
 * Runs the migrator against throwaway databases.
 *
 * Creates and drops its own databases, so TEST_DATABASE_URL needs a role that
 * may CREATE DATABASE. Skipped unless TEST_DATABASE_URL is set:
 *   TEST_DATABASE_URL=postgres://... npx vitest run tests/integration
 */
import pg from "pg"
import { afterAll, describe, expect, it } from "vitest"

import { runMigrations } from "@/database/migrate"

const url = process.env.TEST_DATABASE_URL
const folder = "./drizzle"

describe.skipIf(!url)("runMigrations", () => {
    const created: string[] = []

    async function freshDatabase(): Promise<pg.Client> {
        const name = `migrate_test_${Date.now()}_${created.length}`
        const admin = new pg.Client({ connectionString: url })
        await admin.connect()
        await admin.query(`CREATE DATABASE "${name}"`)
        await admin.end()
        created.push(name)
        const target = new URL(url as string)
        target.pathname = `/${name}`
        const client = new pg.Client({ connectionString: target.toString() })
        await client.connect()
        return client
    }

    afterAll(async () => {
        const admin = new pg.Client({ connectionString: url })
        await admin.connect()
        for (const name of created) {
            await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
        }
        await admin.end()
    })

    it("creates the schema on an empty database, then has nothing to do", async () => {
        const client = await freshDatabase()
        try {
            expect(await runMigrations(client, folder)).toEqual({
                baselined: false,
                applied: 1
            })
            expect(await runMigrations(client, folder)).toEqual({
                baselined: false,
                applied: 0
            })
        } finally {
            await client.end()
        }
    })

    it("records the baseline when older migration history exists", async () => {
        // Prod had rows from the hand-written migrations that came before the
        // baseline. Running the baseline there would fail on CREATE TYPE.
        const client = await freshDatabase()
        try {
            await runMigrations(client, folder)
            await client.query("DELETE FROM drizzle.__drizzle_migrations")
            await client.query(
                "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('legacy', 1766955246750)"
            )

            expect(await runMigrations(client, folder)).toEqual({
                baselined: true,
                applied: 0
            })
            expect(await runMigrations(client, folder)).toEqual({
                baselined: false,
                applied: 0
            })
        } finally {
            await client.end()
        }
    })

    it("stops and lists what is missing when the schema has drifted", async () => {
        const client = await freshDatabase()
        try {
            await runMigrations(client, folder)
            await client.query("DELETE FROM drizzle.__drizzle_migrations")
            await client.query('ALTER TABLE "apps" DROP COLUMN "notes"')

            await expect(runMigrations(client, folder)).rejects.toThrow(
                /column public\.apps\.notes/
            )
        } finally {
            await client.end()
        }
    })
})
