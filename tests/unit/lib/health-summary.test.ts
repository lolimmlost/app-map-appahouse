import { describe, expect, it } from "vitest"

import {
    buildHealthSummary,
    DEFAULT_DOWN_LIMIT,
    MAX_DOWN_LIMIT,
    MAX_ERROR_LENGTH,
    parseDownLimit,
    type SummaryAppRow,
    type SummaryCacheRow
} from "@/lib/server/health-summary.server"

const now = new Date("2026-12-19T12:00:00Z")
const t = (iso: string) => new Date(iso)

function app(
    id: string,
    name: string,
    enabled: boolean | null = true
): SummaryAppRow {
    return { id, name, healthCheckEnabled: enabled }
}

function row(
    appId: string,
    status: SummaryCacheRow["status"],
    lastChecked: Date | null = t("2026-12-19T11:55:00Z"),
    error: string | null = null
): SummaryCacheRow {
    return { appId, status, lastChecked, error }
}

describe("buildHealthSummary", () => {
    it("counts up, down and unknown across monitored apps", () => {
        const summary = buildHealthSummary(
            [
                app("a", "Alpha"),
                app("b", "Beta"),
                app("c", "Gamma"),
                app("d", "Delta")
            ],
            [
                row("a", "online"),
                row("b", "offline", undefined, "timeout"),
                row("c", "unknown")
            ],
            { now }
        )
        expect(summary).toMatchObject({
            monitored: 4,
            up: 1,
            down: 1,
            unknown: 2
        })
        expect(summary.downApps).toEqual([
            {
                id: "b",
                name: "Beta",
                lastChecked: "2026-12-19T11:55:00.000Z",
                error: "timeout"
            }
        ])
        expect(summary.generatedAt).toBe("2026-12-19T12:00:00.000Z")
    })

    it("ignores apps without health checks, even with a stale cache row", () => {
        const summary = buildHealthSummary(
            [
                app("a", "Alpha"),
                app("b", "Beta", false),
                app("c", "Gamma", null)
            ],
            [row("a", "online"), row("b", "offline"), row("c", "offline")],
            { now }
        )
        expect(summary).toMatchObject({
            monitored: 1,
            up: 1,
            down: 0,
            unknown: 0,
            downApps: []
        })
    })

    it("ignores cache rows for apps that no longer exist", () => {
        const summary = buildHealthSummary(
            [app("a", "Alpha")],
            [row("gone", "offline")],
            { now }
        )
        expect(summary.down).toBe(0)
        expect(summary.unknown).toBe(1)
    })

    it("sorts the down list by name and caps it", () => {
        const apps = ["Zed", "Mid", "Alpha"].map((n, i) => app(String(i), n))
        const cached = apps.map((a) => row(a.id, "offline"))
        const summary = buildHealthSummary(apps, cached, { now, downLimit: 2 })
        expect(summary.down).toBe(3)
        expect(summary.downApps.map((d) => d.name)).toEqual(["Alpha", "Mid"])
        expect(summary.downAppsTruncated).toBe(true)
    })

    it("reports the most recent check time, or null with no checks", () => {
        const summary = buildHealthSummary(
            [app("a", "A"), app("b", "B"), app("c", "C")],
            [
                row("a", "online", t("2026-12-19T10:00:00Z")),
                row("b", "offline", t("2026-12-19T11:30:00Z")),
                row("c", "online", null)
            ],
            { now }
        )
        expect(summary.lastChecked).toBe("2026-12-19T11:30:00.000Z")
        expect(
            buildHealthSummary([app("a", "A")], [], { now }).lastChecked
        ).toBeNull()
    })

    it("cuts long error messages", () => {
        const long = "x".repeat(500)
        const summary = buildHealthSummary(
            [app("a", "A")],
            [row("a", "offline", undefined, long)],
            {
                now
            }
        )
        const error = summary.downApps[0].error!
        expect(error.length).toBe(MAX_ERROR_LENGTH)
        expect(error.endsWith("…")).toBe(true)
    })

    it("handles an empty account", () => {
        expect(buildHealthSummary([], [], { now })).toEqual({
            monitored: 0,
            up: 0,
            down: 0,
            unknown: 0,
            downApps: [],
            downAppsTruncated: false,
            lastChecked: null,
            generatedAt: "2026-12-19T12:00:00.000Z"
        })
    })
})

describe("parseDownLimit", () => {
    it("defaults when missing or invalid", () => {
        for (const raw of [null, "", " ", "abc", "-1", "2.5"]) {
            expect(parseDownLimit(raw)).toBe(DEFAULT_DOWN_LIMIT)
        }
    })

    it("accepts 0 and clamps to the max", () => {
        expect(parseDownLimit("0")).toBe(0)
        expect(parseDownLimit("3")).toBe(3)
        expect(parseDownLimit("9999")).toBe(MAX_DOWN_LIMIT)
    })
})
