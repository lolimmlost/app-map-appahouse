/**
 * GET /api/v1/health/summary through the real v1 handler. Auth and the DB are
 * mocked; the scope check, routing order (summary before :appId) and the
 * response shape are what's under test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const hoisted = vi.hoisted(() => ({
    scopes: ["read:health"] as string[],
    apps: [] as unknown[],
    cache: [] as unknown[],
    appsFindFirst: vi.fn()
}))

vi.mock("@/lib/server/api-auth.server", async (importOriginal) => {
    const actual =
        await importOriginal<typeof import("@/lib/server/api-auth.server")>()
    return {
        ...actual,
        authenticateApiRequest: vi.fn(async () => ({
            success: true,
            apiKeyId: "key-1",
            userId: "user-1",
            scopes: hoisted.scopes
        })),
        logApiRequest: vi.fn(async () => {})
    }
})

vi.mock("@/lib/server/get-db", () => ({
    getDb: async () => ({
        query: {
            apps: {
                findMany: async () => hoisted.apps,
                findFirst: hoisted.appsFindFirst
            },
            healthCache: { findMany: async () => hoisted.cache }
        }
    })
}))

const { Route } = await import("@/routes/api/v1/$")

type Handler = (ctx: {
    request: Request
    params: { _splat: string }
}) => Promise<Response>

function get(path: string): Promise<Response> {
    const handlers = (
        Route.options as unknown as { server: { handlers: { GET: Handler } } }
    ).server.handlers
    const url = `https://appmap.example/api/v1/${path}`
    return handlers.GET({
        request: new Request(url, {
            headers: { Authorization: "Bearer apmap_placeholder" }
        }),
        params: { _splat: path.split("?")[0] }
    })
}

describe("GET /api/v1/health/summary", () => {
    beforeEach(() => {
        hoisted.scopes = ["read:health"]
        hoisted.apps = [
            { id: "a", name: "Jellyfin", healthCheckEnabled: true },
            { id: "b", name: "Sonarr", healthCheckEnabled: true },
            { id: "c", name: "Notes", healthCheckEnabled: false }
        ]
        hoisted.cache = [
            {
                appId: "a",
                status: "online",
                lastChecked: new Date("2026-12-19T11:00:00Z"),
                error: null
            },
            {
                appId: "b",
                status: "offline",
                lastChecked: new Date("2026-12-19T11:01:00Z"),
                error: "ECONNREFUSED"
            }
        ]
        hoisted.appsFindFirst.mockReset()
    })

    it("returns the compact summary with a read:health key", async () => {
        const res = await get("health/summary")
        expect(res.status).toBe(200)
        expect(res.headers.get("Cache-Control")).toBe("no-store")
        const body = await res.json()
        expect(body.data).toMatchObject({
            monitored: 2,
            up: 1,
            down: 1,
            unknown: 0,
            downApps: [{ id: "b", name: "Sonarr", error: "ECONNREFUSED" }],
            lastChecked: "2026-12-19T11:01:00.000Z"
        })
        // Not treated as /health/:appId with id "summary".
        expect(hoisted.appsFindFirst).not.toHaveBeenCalled()
    })

    it("honours ?limit=", async () => {
        const body = await (await get("health/summary?limit=0")).json()
        expect(body.data.downApps).toEqual([])
        expect(body.data.downAppsTruncated).toBe(true)
    })

    it("rejects a key without read:health", async () => {
        hoisted.scopes = ["read:apps"]
        const res = await get("health/summary")
        expect(res.status).toBe(403)
        expect((await res.json()).error.code).toBe("FORBIDDEN")
    })

    it("accepts an admin key", async () => {
        hoisted.scopes = ["admin"]
        expect((await get("health/summary")).status).toBe(200)
    })
})
