/**
 * Apply database migrations, then exit. Exits non-zero on any failure, so
 * docker-entrypoint.sh stops before starting the server.
 *
 *   npm run db:migrate                  (from a checkout, uses DATABASE_URL)
 *   node .output/migrate/migrate.mjs    (in the Docker image)
 *
 * MIGRATIONS_FOLDER overrides where the migrations are (default ./drizzle).
 */
import pg from "pg"
import { runMigrations } from "../src/database/migrate"

async function main() {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error("DATABASE_URL is required")
    const folder = process.env.MIGRATIONS_FOLDER || "./drizzle"

    const client = new pg.Client({ connectionString })
    await client.connect()
    try {
        const { baselined, applied } = await runMigrations(client, folder)
        if (baselined) {
            console.log(
                "Migrations: the existing schema matches the baseline, recorded it as applied"
            )
        }
        console.log(
            applied > 0
                ? `Migrations: applied ${applied}`
                : "Migrations: up to date"
        )
    } finally {
        await client.end()
    }
}

main().catch((error) => {
    console.error(
        "Migrations failed:",
        error instanceof Error ? error.message : error
    )
    process.exit(1)
})
