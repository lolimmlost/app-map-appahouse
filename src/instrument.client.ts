/**
 * Starts Sentry in the browser. src/client.tsx imports this first, so the
 * SDK is up before the router and the app load.
 */
import { initClientSentry } from "@/lib/sentry/client-init"

initClientSentry()
