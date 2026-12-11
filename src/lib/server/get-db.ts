/**
 * Lazy database loader for server functions.
 * This ensures the database module is only imported when actually needed,
 * preventing it from being bundled into the client.
 */

let cachedDb: Awaited<typeof import("@/database/db.server")> | null = null;

export async function getDb() {
    if (!cachedDb) {
        cachedDb = await import("@/database/db.server");
        // Encrypt integration secrets stored before encryption at rest (runs once).
        const { encryptLegacyIntegrationSecrets } = await import("./integration-secrets.server");
        void encryptLegacyIntegrationSecrets();
    }
    return cachedDb.db;
}

export async function getDbModule() {
    if (!cachedDb) {
        cachedDb = await import("@/database/db.server");
    }
    return cachedDb;
}
