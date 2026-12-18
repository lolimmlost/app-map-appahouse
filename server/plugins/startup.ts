/**
 * Loads the app once at startup, so work that src/server.ts starts (the
 * health check runner) begins when the server boots, not on the first visit.
 *
 * Nitro only loads the app's server bundle when a request arrives. This
 * plugin sends one in-process request to /api/health right after startup.
 * It doesn't go over the network, and a failure is only logged.
 */
import { definePlugin } from "nitro"

export default definePlugin((nitroApp) => {
    setTimeout(() => {
        Promise.resolve()
            .then(() =>
                nitroApp.fetch(new Request("http://localhost/api/health"))
            )
            .catch((error: unknown) => {
                console.error("Startup request to /api/health failed", error)
            })
    }, 0)
})
