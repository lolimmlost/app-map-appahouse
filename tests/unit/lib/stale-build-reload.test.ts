import { describe, expect, it, vi } from "vitest"
import { reloadForStaleBuild } from "@/lib/stale-build-reload"

function fakeDeps(start = 1_000_000) {
    const store = new Map<string, string>()
    let t = start
    return {
        deps: {
            storage: {
                getItem: (k: string) => store.get(k) ?? null,
                setItem: (k: string, v: string) => void store.set(k, v)
            },
            reload: vi.fn(),
            now: () => t
        },
        advance: (ms: number) => {
            t += ms
        }
    }
}

describe("reloadForStaleBuild", () => {
    it("reloads the first time a stale chunk fails", () => {
        const { deps } = fakeDeps()
        expect(reloadForStaleBuild(deps)).toBe(true)
        expect(deps.reload).toHaveBeenCalledOnce()
    })

    it("does not reload again within the cooldown, so a missing chunk can't loop", () => {
        const { deps, advance } = fakeDeps()
        reloadForStaleBuild(deps)
        advance(3_000)
        expect(reloadForStaleBuild(deps)).toBe(false)
        expect(deps.reload).toHaveBeenCalledOnce()
    })

    it("reloads again after the cooldown, for the next deploy", () => {
        const { deps, advance } = fakeDeps()
        reloadForStaleBuild(deps)
        advance(60_000)
        expect(reloadForStaleBuild(deps)).toBe(true)
        expect(deps.reload).toHaveBeenCalledTimes(2)
    })
})
