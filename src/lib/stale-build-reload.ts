/**
 * After a deploy, a tab still running the previous build lazy-loads chunk files
 * (`/assets/<name>-<hash>.js`) that no longer exist. Vite reports that as a
 * `vite:preloadError` event; reloading fetches the current build's HTML and chunks.
 *
 * A reload is skipped if one already happened in the last `cooldownMs`, so a
 * chunk that is genuinely missing on the current build can't cause a reload loop.
 */
const STORAGE_KEY = "appmap:stale-build-reload-at"

export interface ReloadDeps {
    storage: Pick<Storage, "getItem" | "setItem">
    reload: () => void
    now: () => number
}

export function reloadForStaleBuild(
    deps: ReloadDeps,
    cooldownMs = 10_000
): boolean {
    const last = Number(deps.storage.getItem(STORAGE_KEY) ?? 0)
    if (deps.now() - last < cooldownMs) return false
    deps.storage.setItem(STORAGE_KEY, String(deps.now()))
    deps.reload()
    return true
}

export function installStaleBuildReload(): () => void {
    const onPreloadError = (event: Event) => {
        let storage: Storage
        try {
            storage = window.sessionStorage
        } catch {
            return // storage blocked: let the error surface instead of risking a loop
        }
        const reloaded = reloadForStaleBuild({
            storage,
            reload: () => window.location.reload(),
            now: Date.now
        })
        if (reloaded) event.preventDefault()
    }
    window.addEventListener("vite:preloadError", onPreloadError)
    return () => window.removeEventListener("vite:preloadError", onPreloadError)
}
