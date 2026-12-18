/**
 * Runs the app's shutdown callbacks when Nitro closes.
 *
 * Nitro already handles SIGTERM and SIGINT: it stops taking new requests,
 * waits for in-flight ones (up to SERVER_SHUTDOWN_TIMEOUT seconds; the
 * Dockerfile sets 30) and then calls the "close" hook. The app code is built
 * separately from this plugin, so it registers its callbacks on a global (see
 * src/lib/server/shutdown.ts), and this plugin runs them here.
 */
import { definePlugin } from "nitro"

const KEY = Symbol.for("appmap.shutdownCallbacks")

export default definePlugin((nitroApp) => {
    nitroApp.hooks.hook("close", async () => {
        const callbacks = ((globalThis as Record<symbol, unknown>)[KEY] ??
            []) as Array<() => Promise<void>>
        for (const callback of callbacks) {
            try {
                await callback()
            } catch (error) {
                console.error("Shutdown callback failed", error)
            }
        }
    })
})
