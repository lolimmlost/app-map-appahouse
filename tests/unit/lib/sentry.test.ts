import type { ErrorEvent, Event } from "@sentry/tanstackstart-react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const sentry = vi.hoisted(() => ({
    init: vi.fn((_options: Record<string, unknown>) => undefined),
    isInitialized: vi.fn(() => false),
    replayIntegration: vi.fn(() => ({ name: "Replay" })),
    getGlobalScope: vi.fn(() => ({ addEventProcessor: vi.fn() }))
}))

vi.mock("@sentry/tanstackstart-react", () => sentry)

import { initClientSentry } from "@/lib/sentry/client-init"
import {
    beforeSend,
    isExpectedError,
    scrubBreadcrumb,
    scrubEvent,
    scrubRecordingEvent,
    scrubReplayEvent,
    scrubUrl,
    sharedSentryOptions
} from "@/lib/sentry/scrub"
import { initServerSentry } from "@/lib/sentry/server-init"

const DSN = "https://public@sentry.example.test/1"
const F = "[Filtered]"

function initOptions() {
    return sentry.init.mock.calls[0]?.[0]
}

beforeEach(() => {
    sentry.init.mockClear()
    sentry.isInitialized.mockReturnValue(false)
})

describe("initServerSentry", () => {
    it("does not start Sentry without SENTRY_DSN", () => {
        expect(initServerSentry({})).toBe(false)
        expect(initServerSentry({ SENTRY_DSN: "  " })).toBe(false)
        expect(sentry.init).not.toHaveBeenCalled()
    })

    it("starts Sentry with the DSN, environment and release", () => {
        const env = {
            SENTRY_DSN: DSN,
            NODE_ENV: "production",
            SOURCE_COMMIT: "abc123"
        }
        expect(initServerSentry(env)).toBe(true)
        expect(sentry.init).toHaveBeenCalledOnce()
        expect(initOptions()).toMatchObject({
            dsn: DSN,
            environment: "production",
            release: "abc123",
            tracesSampleRate: 0.1,
            traceLifecycle: "static",
            dataCollection: {
                userInfo: false,
                cookies: false,
                httpHeaders: false,
                httpBodies: []
            }
        })
    })

    it("does not start Sentry twice", () => {
        sentry.isInitialized.mockReturnValue(true)
        expect(initServerSentry({ SENTRY_DSN: DSN })).toBe(true)
        expect(sentry.init).not.toHaveBeenCalled()
    })
})

describe("initClientSentry", () => {
    it("does not start Sentry without VITE_SENTRY_DSN", () => {
        expect(initClientSentry(undefined, "production")).toBe(false)
        expect(initClientSentry("", "production")).toBe(false)
        expect(sentry.init).not.toHaveBeenCalled()
    })

    it("starts Sentry without Session Replay", () => {
        expect(initClientSentry(DSN, "development")).toBe(true)
        expect(initOptions()).toMatchObject({
            environment: "development",
            tracesSampleRate: 1.0
        })
        expect(initOptions()).not.toHaveProperty("integrations")
        expect(initOptions()).not.toHaveProperty("replaysOnErrorSampleRate")
        expect(sentry.replayIntegration).not.toHaveBeenCalled()
    })
})

describe("scrubUrl", () => {
    it("redacts every secret query key, in any case", () => {
        const query = "token=1&key=2&api_key=3&code=4&PASSWORD=5&page=6"
        const expected = [
            `token=${F}`,
            `key=${F}`,
            `api_key=${F}`,
            `code=${F}`,
            `PASSWORD=${F}`,
            "page=6"
        ].join("&")
        expect(scrubUrl(`https://app.test/cb?${query}`)).toBe(
            `https://app.test/cb?${expected}`
        )
    })

    it("keeps keys that only contain a secret word", () => {
        const url = "/x?monkey=1&apikey=2&key_id=3"
        expect(scrubUrl(url)).toBe(url)
    })

    it("redacts fragments and messages", () => {
        expect(scrubUrl("/cb#code=abc")).toBe(`/cb#code=${F}`)
        expect(scrubUrl("GET /a?token=abc 500")).toBe(`GET /a?token=${F} 500`)
    })
})

describe("scrubEvent", () => {
    it("strips credentials, bodies and secret query values", () => {
        const event = scrubEvent({
            request: {
                url: "https://app.test/a?token=secret&x=1",
                query_string: "token=secret&x=1",
                headers: {
                    Cookie: "session=1",
                    Authorization: "Bearer abc",
                    "User-Agent": "test"
                },
                cookies: { session: "1" },
                data: { password: "hunter2" }
            },
            breadcrumbs: [{ category: "fetch", data: { url: "/a?key=1" } }]
        } as Event)

        expect(event.request?.url).toBe(`https://app.test/a?token=${F}&x=1`)
        expect(event.request?.query_string).toBe(`token=${F}&x=1`)
        expect(event.request?.headers).toEqual({ "User-Agent": "test" })
        expect(event.request?.cookies).toBeUndefined()
        expect(event.request?.data).toBeUndefined()
        expect(event.breadcrumbs?.[0]?.data?.url).toBe(`/a?key=${F}`)
    })

    it("redacts query strings given as pairs or as an object", () => {
        const pairs = scrubEvent({
            request: {
                query_string: [
                    ["code", "1"],
                    ["page", "2"]
                ]
            }
        } as Event)
        expect(pairs.request?.query_string).toEqual([
            ["code", F],
            ["page", "2"]
        ])

        const object = scrubEvent({
            request: { query_string: { password: "1", page: "2" } }
        } as Event)
        expect(object.request?.query_string).toEqual({
            password: F,
            page: "2"
        })
    })

    it("redacts span URLs in transactions", () => {
        const event = scrubEvent<Event>({
            type: "transaction",
            spans: [
                {
                    span_id: "1",
                    trace_id: "1",
                    start_timestamp: 0,
                    status: "ok",
                    data: { "url.full": "https://x.test/?key=abc" }
                }
            ]
        })
        expect(event.spans?.[0]?.data["url.full"]).toBe(
            `https://x.test/?key=${F}`
        )
    })
})

describe("scrubBreadcrumb", () => {
    it("redacts navigation URLs and messages", () => {
        const breadcrumb = scrubBreadcrumb({
            category: "navigation",
            message: "to /reset?token=abc",
            data: { from: "/a?code=1", to: "/b?token=2" }
        })
        expect(breadcrumb).toEqual({
            category: "navigation",
            message: `to /reset?token=${F}`,
            data: { from: `/a?code=${F}`, to: `/b?token=${F}` }
        })
    })
})

describe("expected errors", () => {
    it("drops redirects, notFound and 4xx errors", () => {
        const notFoundError = Object.assign(new Error("no"), {
            statusCode: 404
        })
        expect(isExpectedError(new Response(null, { status: 307 }))).toBe(true)
        expect(isExpectedError({ isNotFound: true })).toBe(true)
        expect(isExpectedError(notFoundError)).toBe(true)

        const hint = { originalException: { status: 401 } }
        expect(beforeSend({} as ErrorEvent, hint)).toBeNull()
    })

    it("keeps real errors and 5xx errors", () => {
        expect(isExpectedError(new Error("boom"))).toBe(false)
        expect(isExpectedError({ statusCode: 500 })).toBe(false)
        expect(isExpectedError(undefined)).toBe(false)

        const event = { message: "boom" } as ErrorEvent
        const hint = { originalException: new Error("boom") }
        expect(beforeSend(event, hint)).toEqual({ message: "boom" })
    })

    it("samples 10% of traces in production and all in development", () => {
        expect(sharedSentryOptions(true).tracesSampleRate).toBe(0.1)
        expect(sharedSentryOptions(false).tracesSampleRate).toBe(1.0)
    })
})

describe("Session Replay scrubbing", () => {
    it("scrubs URLs in Replay's own navigation and meta entries", () => {
        const nav = scrubRecordingEvent({
            type: 5,
            data: {
                tag: "performanceSpan",
                payload: {
                    description: "/reset?token=t1",
                    data: { previous: "/cb?code=c1" }
                }
            }
        })
        expect(nav.data).toEqual({
            tag: "performanceSpan",
            payload: {
                description: "/reset?token=[Filtered]",
                data: { previous: "/cb?code=[Filtered]" }
            }
        })
        const meta = scrubRecordingEvent({
            type: 4,
            data: { href: "https://a.test/x?token=t1", width: 1 }
        })
        expect(meta.data).toEqual({
            href: "https://a.test/x?token=[Filtered]",
            width: 1
        })
    })

    it("leaves DOM snapshots to Replay's own masking", () => {
        const snapshot = {
            type: 2,
            data: { node: { textContent: "/x?token=t1" } }
        }
        expect(scrubRecordingEvent(snapshot)).toBe(snapshot)
    })

    it("scrubs a replay event's page URLs and ignores other events", () => {
        const replay = scrubReplayEvent({
            type: "replay_event",
            urls: ["https://a.test/x?token=t1", "/ok"]
        } as unknown as Event) as Event & { urls: string[] }
        expect(replay.urls).toEqual([
            "https://a.test/x?token=[Filtered]",
            "/ok"
        ])
        const error = { message: "/x?token=t1" } as Event
        expect(scrubReplayEvent(error)).toBe(error)
        expect(error.message).toBe("/x?token=t1")
    })
})
