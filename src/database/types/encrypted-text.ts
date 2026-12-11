import { customType } from "drizzle-orm/pg-core"

// Relative import: drizzle-kit loads the schema without the @/ alias.
import {
    decryptSecret,
    encryptSecret
} from "../../lib/server/secret-box.server"

/**
 * A text column encrypted at rest (AES-256-GCM). Reads return plaintext and
 * writes store ciphertext, so callers work with plain strings. The key is
 * only read on first use, so drizzle-kit can load the schema without it.
 */
export const encryptedText = customType<{ data: string; driverData: string }>({
    dataType() {
        return "text"
    },
    toDriver(value) {
        return encryptSecret(value)
    },
    fromDriver(value) {
        return decryptSecret(value)
    }
})
