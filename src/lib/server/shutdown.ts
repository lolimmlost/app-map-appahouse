/**
 * Register work to run when the server shuts down, after in-flight requests
 * finish. server/plugins/shutdown.ts runs these from Nitro's "close" hook.
 */
const KEY = Symbol.for("appmap.shutdownCallbacks")

export function onShutdown(callback: () => Promise<void>): void {
    const store = globalThis as Record<symbol, unknown>
    if (!store[KEY]) store[KEY] = []
    const callbacks = store[KEY] as Array<() => Promise<void>>
    if (!callbacks.includes(callback)) callbacks.push(callback)
}
