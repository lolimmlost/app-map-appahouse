/**
 * Browser-side Sentry init, run from src/instrument.client.ts before the app
 * hydrates. Does nothing without VITE_SENTRY_DSN (a build-time variable).
 * The release comes from the page: the Sentry Vite plugin writes it into
 * each page when SOURCE_COMMIT was set at build time.
 */
import * as Sentry from "@sentry/tanstackstart-react"
import {
    scrubRecordingEvent,
    scrubReplayEvent,
    sharedSentryOptions
} from "./scrub"

export function initClientSentry(
    dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN,
    mode: string = import.meta.env.MODE
): boolean {
    const trimmed = dsn?.trim()
    if (!trimmed) {
        return false
    }
    if (Sentry.isInitialized()) {
        return true
    }
    Sentry.init({
        dsn: trimmed,
        environment: mode,
        ...sharedSentryOptions(mode === "production"),
        // Replays only for sessions that hit an error, with Sentry's default
        // masking (all text and inputs masked, media blocked). Their URLs are
        // scrubbed like everything else.
        integrations: [
            Sentry.replayIntegration({
                beforeAddRecordingEvent: scrubRecordingEvent
            })
        ],
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 1.0
    })
    // Replay events skip beforeSend; this scrubs the page URLs they carry.
    Sentry.getGlobalScope().addEventProcessor(scrubReplayEvent)
    return true
}
