import { describe, expect, it } from "vitest"
import { EnvError, parseServerEnv } from "@/env/server"

const valid = {
    DATABASE_URL: "postgresql://u:p@db:5432/appmap",
    BETTER_AUTH_SECRET: "a-long-random-secret"
}

describe("parseServerEnv", () => {
    it("accepts a minimal valid env and fills defaults", () => {
        const env = parseServerEnv(valid)
        expect(env.BETTER_AUTH_URL).toBe("http://localhost:4175")
        expect(env.TRUSTED_ORIGINS).toEqual([])
        expect(env.AUTHENTIK_CLIENT_ID).toBeUndefined()
    })

    it("splits comma-separated lists", () => {
        const env = parseServerEnv({
            ...valid,
            TRUSTED_ORIGINS: "https://a.example, http://10.0.0.5:4175 ,",
            DISCOVERY_NETWORKS: "10.0.0.0/24"
        })
        expect(env.TRUSTED_ORIGINS).toEqual([
            "https://a.example",
            "http://10.0.0.5:4175"
        ])
        expect(env.DISCOVERY_NETWORKS).toEqual(["10.0.0.0/24"])
    })

    it("reports every missing value at once", () => {
        expect(() => parseServerEnv({})).toThrow(EnvError)
        expect(() => parseServerEnv({})).toThrow(
            /DATABASE_URL[\s\S]*BETTER_AUTH_SECRET/
        )
    })

    it("rejects a non-postgres DATABASE_URL", () => {
        expect(() =>
            parseServerEnv({ ...valid, DATABASE_URL: "mysql://x" })
        ).toThrow(/postgres/)
    })

    it("rejects the placeholder secret in production only", () => {
        const placeholder = {
            ...valid,
            BETTER_AUTH_SECRET: "change-me-in-production"
        }
        expect(() =>
            parseServerEnv({ ...placeholder, NODE_ENV: "production" })
        ).toThrow(/placeholder/)
        expect(() => parseServerEnv(placeholder)).not.toThrow()
    })

    it("runs the health check runner unless it is set to false", () => {
        expect(parseServerEnv(valid).HEALTH_RUNNER_ENABLED).toBe(true)
        expect(
            parseServerEnv({ ...valid, HEALTH_RUNNER_ENABLED: "true" })
                .HEALTH_RUNNER_ENABLED
        ).toBe(true)
        expect(
            parseServerEnv({ ...valid, HEALTH_RUNNER_ENABLED: " False " })
                .HEALTH_RUNNER_ENABLED
        ).toBe(false)
    })
})
