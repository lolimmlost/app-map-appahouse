/**
 * AES-256-GCM encryption for integration secrets stored in the database.
 *
 * Stored format: "enc:v1:<iv>:<tag>:<ciphertext>" (base64url parts). Values
 * without the prefix are legacy plaintext: they are read as-is and encrypted
 * by encryptLegacyIntegrationSecrets() on startup.
 *
 * The key comes from INTEGRATION_ENCRYPTION_KEY, or is derived from
 * BETTER_AUTH_SECRET when that is unset. Changing whichever one is in use
 * makes the stored secrets unreadable.
 */
import {
    createCipheriv,
    createDecipheriv,
    hkdfSync,
    randomBytes
} from "node:crypto"

// Relative import: drizzle-kit loads the schema (and so this file) without the @/ alias.
import { getServerEnv } from "../../env/server"

const PREFIX = "enc:v1:"

let cachedKey: Buffer | undefined

function getKey(): Buffer {
    if (!cachedKey) {
        const env = getServerEnv()
        const material =
            env.INTEGRATION_ENCRYPTION_KEY ?? env.BETTER_AUTH_SECRET
        cachedKey = Buffer.from(
            hkdfSync("sha256", material, "appmap", "integration-secrets:v1", 32)
        )
    }
    return cachedKey
}

export function isEncryptedSecret(value: string): boolean {
    return value.startsWith(PREFIX)
}

export function encryptSecret(plaintext: string): string {
    if (isEncryptedSecret(plaintext)) return plaintext
    const iv = randomBytes(12)
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv)
    const ciphertext = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final()
    ])
    const tag = cipher.getAuthTag()
    return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`
}

export function decryptSecret(stored: string): string {
    if (!isEncryptedSecret(stored)) return stored
    const [iv, tag, ciphertext] = stored.slice(PREFIX.length).split(":")
    if (!iv || !tag || ciphertext === undefined) {
        throw new Error("Stored integration secret is malformed")
    }
    try {
        const decipher = createDecipheriv(
            "aes-256-gcm",
            getKey(),
            Buffer.from(iv, "base64url")
        )
        decipher.setAuthTag(Buffer.from(tag, "base64url"))
        return Buffer.concat([
            decipher.update(Buffer.from(ciphertext, "base64url")),
            decipher.final()
        ]).toString("utf8")
    } catch {
        throw new Error(
            "Cannot decrypt a stored integration secret: INTEGRATION_ENCRYPTION_KEY (or BETTER_AUTH_SECRET) changed"
        )
    }
}
