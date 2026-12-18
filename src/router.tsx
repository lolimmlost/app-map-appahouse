import * as Sentry from "@sentry/tanstackstart-react"
import { createRouter } from "@tanstack/react-router"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"
import { QueryClient } from "@tanstack/react-query"
import { RouteError } from "./components/route-error"

// Import the generated route tree
import { routeTree } from "./routeTree.gen"

// Create a new router instance
export const getRouter = () => {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 1000 * 60 * 5, // 5 minutes
            },
        },
    })

    const router = createRouter({
        routeTree,
        scrollRestoration: true,
        defaultPreloadStaleTime: 0,
        defaultErrorComponent: RouteError,
        context: { queryClient },
    })

    // Set up SSR Query integration - this wraps the router with QueryClientProvider
    setupRouterSsrQueryIntegration({ router, queryClient })

    // Navigation tracing in the browser, once Sentry is up (no DSN = no SDK).
    if (!router.isServer && Sentry.isInitialized()) {
        Sentry.addIntegration(
            Sentry.tanstackRouterBrowserTracingIntegration(router)
        )
    }

    return router
}
