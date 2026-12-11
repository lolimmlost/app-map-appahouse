import { describe, expect, it } from "vitest"

import { pickFields, withoutServerFields } from "@/lib/server/client-data"

describe("withoutServerFields", () => {
    it("drops the columns the server owns", () => {
        const data = {
            id: "x",
            userId: "someone-else",
            createdAt: new Date(0),
            updatedAt: new Date(0),
            name: "Media"
        }
        expect(withoutServerFields(data)).toEqual({ name: "Media" })
    })

    it("drops extra keys when asked", () => {
        const data = { name: "Page", slug: "page", appIds: ["a"] }
        expect(withoutServerFields(data, ["slug", "appIds"])).toEqual({
            name: "Page"
        })
    })

    it("does not change the input", () => {
        const data = { userId: "u", name: "n" }
        withoutServerFields(data)
        expect(data).toEqual({ userId: "u", name: "n" })
    })
})

describe("pickFields", () => {
    it("keeps only the listed keys that are present", () => {
        const data = {
            id: "entry",
            statusPageId: "other-page",
            appId: "other-app",
            displayName: "API",
            visible: false
        } as Record<string, unknown>
        expect(
            pickFields(data, ["displayName", "visible", "sortOrder"])
        ).toEqual({
            displayName: "API",
            visible: false
        })
    })
})
