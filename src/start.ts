/**
 * Start instance: global request and server-function middleware.
 * Sentry's middleware goes first so it sees errors from everything after it.
 * Defining a start instance turns off Start's built-in CSRF check, so it is
 * added back here for server functions, as Start's default does.
 */
import {
    sentryGlobalFunctionMiddleware,
    sentryGlobalRequestMiddleware
} from "@sentry/tanstackstart-react"
import { createCsrfMiddleware, createStart } from "@tanstack/react-start"

const csrfMiddleware = createCsrfMiddleware({
    filter: (ctx) => ctx.handlerType === "serverFn"
})

export const startInstance = createStart(() => ({
    requestMiddleware: [sentryGlobalRequestMiddleware, csrfMiddleware],
    functionMiddleware: [sentryGlobalFunctionMiddleware]
}))
