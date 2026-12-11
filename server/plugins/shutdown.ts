/**
 * Runs the app's shutdown callbacks when Nitro closes.
 *
 * Nitro already handles SIGTERM and SIGINT: it stops taking new requests,
 * waits for in-flight ones (up to NITRO_SHUTDOWN_TIMEOUT, 30 s by default)
 * and then calls the "close" hook. The app code is built separately from
 * this plugin, so it registers its callbacks on a global (see
 * src/lib/server/shutdown.ts), and this plugin runs them here.
 */
import { defineNitroPlugin } from "nitropack/runtime"

const KEY = Symbol.for("appmap.shutdownCallbacks")

export default defineNitroPlugin((nitroApp) => {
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
