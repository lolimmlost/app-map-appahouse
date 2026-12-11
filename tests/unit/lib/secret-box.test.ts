import { beforeAll, describe, expect, it } from "vitest"

import { toClientIntegration } from "@/lib/server/integration-secrets.server"

type SecretBox = typeof import("@/lib/server/secret-box.server")
let box: SecretBox

beforeAll(async () => {
    process.env.DATABASE_URL ??= "postgres://test@localhost/test"
    box = await import("@/lib/server/secret-box.server")
})

describe("secret box", () => {
    it("round-trips a secret and does not store it in plain text", () => {
        const stored = box.encryptSecret("sonarr-api-key")
        expect(stored.startsWith("enc:v1:")).toBe(true)
        expect(stored).not.toContain("sonarr-api-key")
        expect(box.decryptSecret(stored)).toBe("sonarr-api-key")
    })

    it("uses a fresh IV each time", () => {
        expect(box.encryptSecret("same")).not.toBe(box.encryptSecret("same"))
    })

    it("reads legacy plaintext as-is and does not double-encrypt", () => {
        expect(box.decryptSecret("legacy-plain")).toBe("legacy-plain")
        const stored = box.encryptSecret("x")
        expect(box.encryptSecret(stored)).toBe(stored)
    })

    it("rejects a tampered value", () => {
        const stored = box.encryptSecret("secret")
        const parts = stored.split(":")
        const ct = Buffer.from(parts[4], "base64url")
        ct[0] ^= 1
        parts[4] = ct.toString("base64url")
        expect(() => box.decryptSecret(parts.join(":"))).toThrow(
            /Cannot decrypt/
        )
    })
})

describe("toClientIntegration", () => {
    it("replaces secrets with flags", () => {
        const row = { id: "1", apiKey: "k", password: null, url: "http://x" }
        const client = toClientIntegration(row)
        expect(client).toEqual({
            id: "1",
            url: "http://x",
            hasApiKey: true,
            hasPassword: false
        })
        expect("apiKey" in client).toBe(false)
        expect("password" in client).toBe(false)
    })
})
