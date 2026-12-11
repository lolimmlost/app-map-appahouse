/**
 * Keeping integration secrets on the server.
 *
 * - toClientIntegration() replaces apiKey/password with hasApiKey/hasPassword
 *   flags before a row is sent to the browser.
 * - Relational queries that reach the browser load the integration with
 *   `columns: { apiKey: false, password: false }`.
 * - encryptLegacyIntegrationSecrets() encrypts values stored before
 *   encryption existed; it runs once per process on first database use.
 */
import { sql } from "drizzle-orm"

import { isEncryptedSecret } from "./secret-box.server"

export function toClientIntegration<
    T extends { apiKey?: string | null; password?: string | null }
>(
    row: T
): Omit<T, "apiKey" | "password"> & {
    hasApiKey: boolean
    hasPassword: boolean
} {
    const { apiKey, password, ...rest } = row
    return {
        ...rest,
        hasApiKey: Boolean(apiKey),
        hasPassword: Boolean(password)
    }
}

let legacyMigration: Promise<void> | undefined

export function encryptLegacyIntegrationSecrets(): Promise<void> {
    legacyMigration ??= run().catch((error) => {
        legacyMigration = undefined
        console.error("Encrypting stored integration secrets failed", error)
    })
    return legacyMigration
}

async function run(): Promise<void> {
    const { db } = await import("@/database/db.server")
    const { integrations } = await import("@/database/schema/integrations")
    const { eq } = await import("drizzle-orm")

    // Raw SQL so the values come back as stored, not decrypted.
    const { rows } = await db.execute<{
        id: string
        api_key: string | null
        password: string | null
    }>(sql`select id, api_key, password from integrations
           where (api_key is not null and api_key not like 'enc:v1:%')
              or (password is not null and password not like 'enc:v1:%')`)

    for (const row of rows) {
        const update: { apiKey?: string; password?: string } = {}
        if (row.api_key && !isEncryptedSecret(row.api_key))
            update.apiKey = row.api_key
        if (row.password && !isEncryptedSecret(row.password))
            update.password = row.password
        // The encryptedText column encrypts on write.
        await db
            .update(integrations)
            .set(update)
            .where(eq(integrations.id, row.id))
    }
    if (rows.length > 0) {
        console.info(
            `Encrypted stored secrets for ${rows.length} integration(s)`
        )
    }
}
