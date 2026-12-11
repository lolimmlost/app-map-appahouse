/**
 * Server function input is typed but not checked at runtime, so a caller can
 * send fields the UI never does. These helpers drop the columns the server
 * owns before client data reaches an insert or update.
 */

/** Columns the server sets: never taken from the client. */
const SERVER_OWNED = ["id", "userId", "createdAt", "updatedAt"] as const

type ServerOwned = (typeof SERVER_OWNED)[number]

/**
 * Copy of `data` without the server-owned columns and any `extra` keys
 * (parent ids such as statusPageId or appId when they must not change).
 */
export function withoutServerFields<
    T extends Record<string, unknown>,
    K extends string = never
>(data: T, extra: readonly K[] = []): Omit<T, ServerOwned | K> {
    const drop = new Set<string>([...SERVER_OWNED, ...extra])
    const copy: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data ?? {})) {
        if (!drop.has(key)) copy[key] = value
    }
    return copy as Omit<T, ServerOwned | K>
}

/** Copy of `data` with only the listed keys (when present). */
export function pickFields<
    T extends Record<string, unknown>,
    K extends keyof T
>(data: T, keys: readonly K[]): Pick<T, K> {
    const copy = {} as Pick<T, K>
    for (const key of keys) {
        if (data && Object.hasOwn(data, key)) copy[key] = data[key]
    }
    return copy
}
