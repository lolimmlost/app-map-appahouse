import * as Sentry from "@sentry/tanstackstart-react"
import {
    ErrorComponent,
    type ErrorComponentProps
} from "@tanstack/react-router"
import { useEffect } from "react"
import { isExpectedError } from "@/lib/sentry/scrub"

/**
 * Default error screen for every route (router.defaultErrorComponent): the
 * router's standard error UI, plus a Sentry report for real errors. Redirects,
 * notFound() and 4xx errors are expected and not reported.
 */
export function RouteError({ error }: ErrorComponentProps) {
    useEffect(() => {
        if (!isExpectedError(error)) {
            Sentry.captureException(error)
        }
    }, [error])

    return <ErrorComponent error={error} />
}
