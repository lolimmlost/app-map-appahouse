/**
 * Applies the migrations in drizzle/ to the database.
 *
 * Runs before the server starts (docker-entrypoint.sh) and from
 * `npm run db:migrate`. It holds a Postgres advisory lock, so two instances
 * starting at once don't migrate at the same time.
 *
 * A database built with `db:push`, or by the hand-written migrations that came
 * before the baseline, has the tables but not the baseline in its history.
 * For that case it checks that every table, column and enum value in the
 * baseline snapshot exists. If they all do, it records the baseline as
 * applied and carries on. If any are missing it stops and lists them, so the
 * deploy fails instead of running on a schema that doesn't match the code.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import type { Client } from "pg"

// Arbitrary key that only the migrator uses for pg_advisory_lock
const LOCK_KEY = 52_000_052

type Snapshot = {
    tables: Record<
        string,
        {
            name: string
            schema: string
            columns: Record<string, { name: string }>
        }
    >
    enums: Record<string, { name: string; schema: string; values: string[] }>
}

export type MigrationOutcome = {
    /** The database had the schema but no history, so the baseline was recorded. */
    baselined: boolean
    /** How many migrations this run applied. */
    applied: number
}

export class SchemaDriftError extends Error {
    constructor(public readonly missing: string[]) {
        super(
            `The database was not created by these migrations and doesn't match the baseline. Missing:\n${missing
                .map((item) => `  - ${item}`)
                .join("\n")}`
        )
    }
}

/** What the baseline snapshot expects that the database doesn't have. */
export async function findBaselineGaps(
    client: Client,
    snapshot: Snapshot
): Promise<string[]> {
    const { rows: columns } = await client.query<{
        table_schema: string
        table_name: string
        column_name: string
    }>(
        "SELECT table_schema, table_name, column_name FROM information_schema.columns"
    )
    const haveColumns = new Set(
        columns.map((c) => `${c.table_schema}.${c.table_name}.${c.column_name}`)
    )
    const haveTables = new Set(
        columns.map((c) => `${c.table_schema}.${c.table_name}`)
    )

    const { rows: enumValues } = await client.query<{
        schema: string
        name: string
        value: string
    }>(
        `SELECT n.nspname AS schema, t.typname AS name, e.enumlabel AS value
         FROM pg_enum e
         JOIN pg_type t ON t.oid = e.enumtypid
         JOIN pg_namespace n ON n.oid = t.typnamespace`
    )
    const haveEnumValues = new Set(
        enumValues.map((e) => `${e.schema}.${e.name}.${e.value}`)
    )

    const missing: string[] = []
    for (const table of Object.values(snapshot.tables)) {
        const tableKey = `${table.schema || "public"}.${table.name}`
        if (!haveTables.has(tableKey)) {
            missing.push(`table ${tableKey}`)
            continue
        }
        for (const column of Object.values(table.columns)) {
            if (!haveColumns.has(`${tableKey}.${column.name}`)) {
                missing.push(`column ${tableKey}.${column.name}`)
            }
        }
    }
    for (const type of Object.values(snapshot.enums)) {
        const typeKey = `${type.schema || "public"}.${type.name}`
        for (const value of type.values) {
            if (!haveEnumValues.has(`${typeKey}.${value}`)) {
                missing.push(`enum value ${typeKey} '${value}'`)
            }
        }
    }
    return missing
}

/**
 * Whether the baseline migration is recorded. A database can have older
 * history (from the hand-written migrations before the baseline) without it;
 * that database still needs the baseline check, not a run of the baseline.
 */
async function hasBaselineRecorded(
    client: Client,
    folder: string
): Promise<boolean> {
    const { rows } = await client.query<{ exists: boolean }>(
        "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists"
    )
    if (!rows[0]?.exists) return false
    const [baseline] = readMigrationFiles({ migrationsFolder: folder })
    if (!baseline) throw new Error(`No migrations found in ${folder}`)
    const { rows: recorded } = await client.query(
        "SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = $1 LIMIT 1",
        [baseline.hash]
    )
    return recorded.length > 0
}

async function hasAppTables(
    client: Client,
    snapshot: Snapshot
): Promise<boolean> {
    const names = Object.values(snapshot.tables).map(
        (t) => `${t.schema || "public"}.${t.name}`
    )
    const { rows } = await client.query<{ count: string }>(
        "SELECT count(*) FROM information_schema.tables WHERE table_schema || '.' || table_name = ANY($1)",
        [names]
    )
    return Number(rows[0]?.count ?? 0) > 0
}

async function countApplied(client: Client): Promise<number> {
    const { rows } = await client.query<{ present: boolean }>(
        "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present"
    )
    if (!rows[0]?.present) return 0
    const { rows: counted } = await client.query<{ count: string }>(
        "SELECT count(*) FROM drizzle.__drizzle_migrations"
    )
    return Number(counted[0]?.count ?? 0)
}

/** Record the first migration as applied without running it. */
async function markBaselineApplied(client: Client, folder: string) {
    const [baseline] = readMigrationFiles({ migrationsFolder: folder })
    if (!baseline) throw new Error(`No migrations found in ${folder}`)
    await client.query('CREATE SCHEMA IF NOT EXISTS "drizzle"')
    await client.query(
        `CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
            id SERIAL PRIMARY KEY,
            hash text NOT NULL,
            created_at bigint
        )`
    )
    await client.query(
        'INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)',
        [baseline.hash, baseline.folderMillis]
    )
}

export async function runMigrations(
    client: Client,
    folder: string
): Promise<MigrationOutcome> {
    const journal = JSON.parse(
        readFileSync(join(folder, "meta", "_journal.json"), "utf8")
    ) as { entries: Array<{ tag: string }> }
    const baselineTag = journal.entries[0]?.tag
    if (!baselineTag) throw new Error(`No migrations found in ${folder}`)
    const snapshot = JSON.parse(
        readFileSync(join(folder, "meta", "0000_snapshot.json"), "utf8")
    ) as Snapshot

    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY])
    try {
        let baselined = false
        // An existing schema (from db:push, or from the hand-written
        // migrations that came before the baseline) is checked against the
        // baseline and recorded, never re-created by running the baseline.
        if (
            !(await hasBaselineRecorded(client, folder)) &&
            (await hasAppTables(client, snapshot))
        ) {
            const missing = await findBaselineGaps(client, snapshot)
            if (missing.length > 0) throw new SchemaDriftError(missing)
            await markBaselineApplied(client, folder)
            baselined = true
        }
        const before = await countApplied(client)
        await migrate(drizzle({ client }), { migrationsFolder: folder })
        return { baselined, applied: (await countApplied(client)) - before }
    } finally {
        await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY])
    }
}
