/**
 * Health Check Server Module
 *
 * This module provides app-level health monitoring for authenticated users.
 * It performs HTTP/TCP health checks against configured app URLs and caches
 * results in the database for performance optimization.
 *
 * ARCHITECTURE OVERVIEW:
 * ----------------------
 * 1. App-Level Monitoring (this file):
 *    - Used by authenticated users to monitor their apps from the dashboard
 *    - Uses the `healthCache` table to store results per user/app
 *    - Leverages the centralized HttpClient for connection pooling and timeout handling
 *    - Triggered by `useHealthStatus` hook in the main app
 *    - The server also checks every enabled app on its TTL in the background
 *      (health-runner.server.ts), so the dashboard usually reads the cache
 *
 * 2. Status Page Monitoring (status-pages.server.ts):
 *    - Public status pages have their OWN health checking mechanism
 *    - `getPublicStatusPageHealth` reads from the SAME `healthCache` table
 *    - `refreshPublicStatusPageHealth` performs LIVE checks for status pages
 *    - Both systems share the same cache, keyed by (appId, userId)
 *
 * CACHE STRATEGY:
 * - Results are cached with a TTL (configurable per-app, default 60s)
 * - Cache is shared between app dashboard and status pages
 * - When cache expires or is empty, a live check is performed
 * - Status pages can trigger their own refresh via `refreshPublicStatusPageHealth`
 *
 * NO DUPLICATE CHECKS:
 * - The cache is shared, so if the main app checks health, status pages
 *   will use the same cached result (and vice versa)
 * - TTL ensures fresh data while preventing excessive API calls
 *
 * @see http-client.server.ts for the centralized HttpClient used here
 */

import { createServerFn } from "@tanstack/react-start";
import { healthCheckUrlFor, runAppHealthCheck } from "./health-check-core.server";

export type HealthStatus = "online" | "offline" | "unknown" | "checking";

export type HealthCheckResult = {
  appId: string;
  status: HealthStatus;
  responseTime?: number;
  lastChecked: string;
  error?: string;
  cached?: boolean; // Indicates if result came from cache
};

// Check health of a single app (with caching support)
export const checkAppHealth = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: { appId: string; forceRefresh?: boolean } }) => {
    const { getDb } = await import("./get-db");
    const { eq } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema/apps");
    const { getCachedHealthResult } = await import("./health-cache.server");

    const session = await getAuthenticatedSession();
    const db = await getDb();
    const { appId, forceRefresh = false } = ctx.data;

    const [app] = await db
      .select()
      .from(apps)
      .where(eq(apps.id, appId))
      .limit(1);

    if (!app || app.userId !== session.user.id) {
      throw new Error("App not found");
    }

    if (!app.healthCheckEnabled) {
      return {
        appId: app.id,
        status: "unknown" as HealthStatus,
        lastChecked: new Date().toISOString(),
        cached: false,
      };
    }

    // Check cache first (unless force refresh)
    if (!forceRefresh) {
      const cached = await getCachedHealthResult(appId, session.user.id);
      if (cached) {
        return {
          appId: app.id,
          status: cached.status as HealthStatus,
          responseTime: cached.responseTime ?? undefined,
          lastChecked: cached.lastChecked.toISOString(),
          error: cached.error ?? undefined,
          cached: true,
        } as HealthCheckResult;
      }
    }
    // A forced refresh skips the cache read above but keeps the cached row, so
    // the alert check still sees the previous status and failure count.

    // No cache hit or force refresh - perform actual check
    if (!healthCheckUrlFor(app)) {
      const result: HealthCheckResult = {
        appId: app.id,
        status: "unknown" as HealthStatus,
        lastChecked: new Date().toISOString(),
        error: "No URL configured for health check",
        cached: false,
      };
      return result;
    }

    const healthResult = await runAppHealthCheck(app);
    return healthResult;
  }
);

// Force refresh health check for a single app (always bypasses cache)
export const forceRefreshAppHealth = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: { appId: string } }) => {
    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema/apps");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    const [app] = await db
      .select()
      .from(apps)
      .where(and(eq(apps.id, ctx.data.appId), eq(apps.userId, session.user.id)))
      .limit(1);

    if (!app) {
      throw new Error("App not found");
    }

    // Keep the cached row: the new result overwrites it, and the alert check
    // needs the previous status and failure count.

    if (!app.healthCheckEnabled) {
      return {
        appId: app.id,
        status: "unknown" as HealthStatus,
        lastChecked: new Date().toISOString(),
        cached: false,
      };
    }

    if (!healthCheckUrlFor(app)) {
      return {
        appId: app.id,
        status: "unknown" as HealthStatus,
        lastChecked: new Date().toISOString(),
        error: "No URL configured for health check",
        cached: false,
      };
    }

    const healthResult = await runAppHealthCheck(app);

    return healthResult;
  }
);

// Check health of all apps for the current user (with caching)
export const checkAllAppsHealth = createServerFn({ method: "GET" }).handler(
  async () => {
    const { getDb } = await import("./get-db");
    const { eq } = await import("drizzle-orm");
    const { getOptionalSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema/apps");
    const { getAllCachedHealthResults } = await import("./health-cache.server");

    const session = await getOptionalSession();
    if (!session) {
      return { results: [], cacheStats: { hits: 0, misses: 0 } };
    }

    const db = await getDb();

    const userApps = await db
      .select()
      .from(apps)
      .where(eq(apps.userId, session.user.id));

    const results: HealthCheckResult[] = [];
    let cacheHits = 0;
    let cacheMisses = 0;

    // Get all cached results first
    const cachedResults = await getAllCachedHealthResults(session.user.id);
    const cachedMap = new Map(cachedResults.map(r => [r.appId, r]));

    // Process each app
    const healthCheckPromises = userApps
      .filter((app) => app.healthCheckEnabled)
      .map(async (app) => {
        // Check cache first
        const cached = cachedMap.get(app.id);
        if (cached) {
          cacheHits++;
          return {
            appId: app.id,
            status: cached.status as HealthStatus,
            responseTime: cached.responseTime ?? undefined,
            lastChecked: cached.lastChecked.toISOString(),
            error: cached.error ?? undefined,
            cached: true,
          } as HealthCheckResult;
        }

        cacheMisses++;
        if (!healthCheckUrlFor(app)) {
          return {
            appId: app.id,
            status: "unknown" as HealthStatus,
            lastChecked: new Date().toISOString(),
            error: "No URL configured",
            cached: false,
          };
        }

        return runAppHealthCheck(app);
      });

    const healthResults = await Promise.allSettled(healthCheckPromises);

    for (const result of healthResults) {
      if (result.status === "fulfilled") {
        results.push(result.value);
      }
    }

    // Add unknown status for apps without health check enabled
    for (const app of userApps) {
      if (!app.healthCheckEnabled) {
        results.push({
          appId: app.id,
          status: "unknown" as HealthStatus,
          lastChecked: new Date().toISOString(),
          cached: false,
        });
      }
    }

    return {
      results,
      cacheStats: { hits: cacheHits, misses: cacheMisses },
    };
  }
);
