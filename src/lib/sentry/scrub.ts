/**
 * Shared Sentry settings for the browser and the server: what to drop, what
 * to scrub, and the sample rates. No Node or browser APIs here, so both SDKs
 * use the same rules. Relative imports with a .ts extension and type-only
 * Sentry imports keep this loadable by Node's type stripping too.
 */
import type {
    Breadcrumb,
    ErrorEvent,
    Event,
    EventHint
} from "@sentry/tanstackstart-react"

/** Query/fragment keys whose values never leave the app. */
export const SECRET_QUERY_KEYS = [
    "token",
    "key",
    "api_key",
    "code",
    "password"
] as const

export const FILTERED = "[Filtered]"

const SECRET_KEYS = new Set<string>(SECRET_QUERY_KEYS)

/** Request headers with credentials or the client IP. Compared lowercase. */
const SECRET_HEADERS = new Set([
    "authorization",
    "cookie",
    "set-cookie",
    "proxy-authorization",
    "x-api-key",
    "x-forwarded-for",
    "x-real-ip"
])

/** `token=...` after the start of a string, `?`, `&`, `#`, `;` or a space. */
const SECRET_PAIR = new RegExp(
    `(^|[?&#;\\s])(${SECRET_QUERY_KEYS.join("|")})=[^&#;\\s]*`,
    "gi"
)

/** Span/breadcrumb data keys that hold a URL or a query string. */
const URL_DATA_KEYS = [
    "url",
    "from",
    "to",
    "http.url",
    "http.target",
    "http.query",
    "url.full",
    "url.query"
]

function isSecretKey(name: string): boolean {
    return SECRET_KEYS.has(name.trim().toLowerCase())
}

/** Redacts secret query/fragment values in a URL, query string or message. */
export function scrubUrl(value: string): string {
    return value.replace(SECRET_PAIR, `$1$2=${FILTERED}`)
}

function scrubQueryString(
    query: NonNullable<Event["request"]>["query_string"]
): NonNullable<Event["request"]>["query_string"] {
    if (typeof query === "string") {
        return scrubUrl(query)
    }
    if (Array.isArray(query)) {
        return query.map(([name, value]): [string, string] => [
            name,
            isSecretKey(name) ? FILTERED : value
        ])
    }
    if (query && typeof query === "object") {
        return Object.fromEntries(
            Object.entries(query).map(([name, value]) => [
                name,
                isSecretKey(name) ? FILTERED : value
            ])
        )
    }
    return query
}

function scrubData<T extends Record<string, unknown>>(data: T): T {
    const scrubbed: Record<string, unknown> = { ...data }
    for (const key of URL_DATA_KEYS) {
        const value = scrubbed[key]
        if (typeof value === "string") {
            scrubbed[key] = scrubUrl(value)
        }
    }
    return scrubbed as T
}

function scrubDeep(value: unknown, depth = 0): unknown {
    if (typeof value === "string") {
        return scrubUrl(value)
    }
    if (depth > 6 || value === null || typeof value !== "object") {
        return value
    }
    if (Array.isArray(value)) {
        return value.map((item) => scrubDeep(item, depth + 1))
    }
    return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
            key,
            scrubDeep(item, depth + 1)
        ])
    )
}

// rrweb event types that hold URLs outside the page's DOM: 4 is the page meta
// (its href), 5 holds Replay's own navigation, resource and fetch entries.
const REPLAY_URL_EVENT_TYPES = new Set([4, 5])

/**
 * Session Replay's beforeAddRecordingEvent. Replay records page and request
 * URLs without going through beforeSend or beforeBreadcrumb, so a secret
 * query value in a URL would reach the recording. Replay masks the page's
 * text itself.
 */
export function scrubRecordingEvent<
    R extends { type?: number; data?: unknown }
>(event: R): R {
    if (REPLAY_URL_EVENT_TYPES.has(event.type ?? -1) && event.data) {
        return { ...event, data: scrubDeep(event.data) }
    }
    return event
}

/**
 * Event processor for replay events, which skip beforeSend: scrubs the page
 * URLs a replay visited, and the rest as scrubEvent does.
 */
export function scrubReplayEvent<T extends Event>(event: T): T {
    if (event.type !== "replay_event") {
        return event
    }
    const replay = event as T & { urls?: unknown }
    if (Array.isArray(replay.urls)) {
        replay.urls = replay.urls.map((url) =>
            typeof url === "string" ? scrubUrl(url) : url
        )
    }
    return scrubEvent(replay)
}

/** Redacts secret query values in a breadcrumb's URLs and message. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
    const scrubbed = { ...breadcrumb }
    if (scrubbed.message !== undefined) {
        scrubbed.message = scrubUrl(scrubbed.message)
    }
    if (scrubbed.data) {
        scrubbed.data = scrubData(scrubbed.data)
    }
    return scrubbed
}

/**
 * Removes cookies, credential headers and request bodies, and redacts secret
 * query values in the request, breadcrumbs and spans of any event.
 */
export function scrubEvent<T extends Event>(event: T): T {
    if (event.request) {
        const request = { ...event.request }
        if (request.url) {
            request.url = scrubUrl(request.url)
        }
        if (request.query_string !== undefined) {
            request.query_string = scrubQueryString(request.query_string)
        }
        if (request.headers) {
            request.headers = Object.fromEntries(
                Object.entries(request.headers).filter(
                    ([name]) => !SECRET_HEADERS.has(name.toLowerCase())
                )
            )
        }
        request.cookies = undefined
        request.data = undefined
        event.request = request
    }
    if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb)
    }
    if (event.spans) {
        event.spans = event.spans.map((span) => ({
            ...span,
            data: scrubData(span.data)
        }))
    }
    const trace = event.contexts?.trace
    if (trace?.data) {
        event.contexts = {
            ...event.contexts,
            trace: { ...trace, data: scrubData(trace.data) }
        }
    }
    if (event.transaction) {
        event.transaction = scrubUrl(event.transaction)
    }
    return event
}

function statusOf(error: object): number | undefined {
    const record = error as { status?: unknown; statusCode?: unknown }
    if (typeof record.statusCode === "number") {
        return record.statusCode
    }
    if (typeof record.status === "number") {
        return record.status
    }
    return undefined
}

/**
 * Errors that are part of normal control flow, not bugs: TanStack redirects
 * and notFound(), and anything carrying a 3xx/4xx status (AppError's
 * statusCode, a thrown Response). Checked by shape rather than with
 * isRedirect/isNotFound so this file doesn't pull the router into the
 * server's Sentry startup bundle; the shapes match router-core's checks.
 */
export function isExpectedError(error: unknown): boolean {
    if (!error || typeof error !== "object") {
        return false
    }
    if ((error as { isNotFound?: unknown }).isNotFound === true) {
        return true
    }
    const status = statusOf(error)
    return status !== undefined && status >= 300 && status < 500
}

export function beforeSend(
    event: ErrorEvent,
    hint: EventHint
): ErrorEvent | null {
    if (isExpectedError(hint.originalException)) {
        return null
    }
    return scrubEvent(event)
}

/** Options both SDKs share. */
export function sharedSentryOptions(isProduction: boolean) {
    return {
        tracesSampleRate: isProduction ? 0.1 : 1.0,
        // Static transactions, so beforeSendTransaction (scrubEvent) runs on
        // them. With SDK 11's default span streaming it would be skipped.
        traceLifecycle: "static" as const,
        // SDK 11 dropped sendDefaultPii (and enableLogs; logs are always on)
        // and collects user info, cookies, headers and bodies by default.
        dataCollection: {
            userInfo: false,
            cookies: false,
            httpHeaders: false,
            httpBodies: [],
            urlQueryParams: { deny: [...SECRET_QUERY_KEYS] }
        },
        beforeSend,
        beforeSendTransaction: scrubEvent,
        beforeBreadcrumb: scrubBreadcrumb
    }
}
