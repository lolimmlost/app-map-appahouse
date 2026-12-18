/**
 * Server-side Sentry init. Called from instrument.server.mjs, which the
 * Sentry Vite plugin bundles into the Nitro build and runs when the
 * production server starts, and from src/server.ts so `npm run dev` reports
 * too. Does nothing without SENTRY_DSN, and nothing the second time.
 */
import * as Sentry from "@sentry/tanstackstart-react"
import { parseSentryEnv } from "../../env/server.ts"
import { sharedSentryOptions } from "./scrub.ts"

export function initServerSentry(
    raw: Record<string, string | undefined> = process.env
): boolean {
    const env = parseSentryEnv(raw)
    if (!env.SENTRY_DSN) {
        return false
    }
    if (Sentry.isInitialized()) {
        return true
    }
    const environment = env.NODE_ENV ?? "development"
    Sentry.init({
        dsn: env.SENTRY_DSN,
        environment,
        // Unset = the release the Sentry Vite plugin baked in from
        // SOURCE_COMMIT at build time, or none.
        release: env.SOURCE_COMMIT,
        ...sharedSentryOptions(environment === "production")
    })
    return true
}
