import { createServerFn } from "@tanstack/react-start";
import { validateInput } from "@/lib/validation";
import {
  createIntegrationSchema,
  updateIntegrationSchema,
  deleteIntegrationSchema,
  testIntegrationSchema,
} from "@/lib/validation/schemas/integration";
import { idSchema } from "@/lib/validation/schemas/common";
import { withErrorHandling } from "./server-fn";

// Types defined locally to avoid importing from schema
type Integration = {
  id: string;
  userId: string;
  name: string;
  type: string;
  url: string;
  apiKey: string | null;
  username: string | null;
  password: string | null;
  allowInsecure: boolean | null;
  enabled: boolean | null;
  createdAt: Date;
  updatedAt: Date;
};

// Get all integrations for the current user
export const getIntegrations = createServerFn({ method: "GET" }).handler(
  withErrorHandling(async () => {
    const { getDb } = await import("./get-db");
    const { eq, asc } = await import("drizzle-orm");
    const { getOptionalSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getOptionalSession();
    if (!session) return { integrations: [] };

    const db = await getDb();
    const result = await db.query.integrations.findMany({
      where: eq(integrations.userId, session.user.id),
      orderBy: [asc(integrations.name)],
    });

    const { toClientIntegration } = await import("./integration-secrets.server");
    return { integrations: result.map(toClientIntegration) };
  }, { operation: "getIntegrations" })
);

// Get a single integration by ID
export const getIntegration = createServerFn({ method: "GET" }).handler(
  withErrorHandling(async (ctx: { data: unknown }) => {
    const { id } = validateInput(idSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    const [integration] = await db
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, id), eq(integrations.userId, session.user.id)))
      .limit(1);

    if (!integration) throw new Error("Integration not found");

    const { toClientIntegration } = await import("./integration-secrets.server");
    return { integration: toClientIntegration(integration) };
  }, { operation: "getIntegration" })
);

// Create a new integration
export const createIntegration = createServerFn({ method: "POST" }).handler(
  withErrorHandling(async (ctx: { data: unknown }) => {
    const validData = validateInput(createIntegrationSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    const [newIntegration] = await db
      .insert(integrations)
      .values({
        ...validData,
        userId: session.user.id,
      })
      .returning();

    const { toClientIntegration } = await import("./integration-secrets.server");
    return toClientIntegration(newIntegration);
  }, { operation: "createIntegration" })
);

// Update an existing integration
export const updateIntegration = createServerFn({ method: "POST" }).handler(
  withErrorHandling(async (ctx: { data: unknown }) => {
    const { id, data } = validateInput(updateIntegrationSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    // Secrets are never sent to the browser, so the edit form starts blank:
    // a blank API key or password means "keep the current value".
    const { apiKey, password, ...rest } = data;
    const [updatedIntegration] = await db
      .update(integrations)
      .set({
        ...rest,
        ...(apiKey ? { apiKey } : {}),
        ...(password ? { password } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(integrations.id, id), eq(integrations.userId, session.user.id)))
      .returning();

    if (!updatedIntegration) throw new Error("Integration not found");

    const { toClientIntegration } = await import("./integration-secrets.server");
    return toClientIntegration(updatedIntegration);
  }, { operation: "updateIntegration" })
);

// Delete an integration
export const deleteIntegration = createServerFn({ method: "POST" }).handler(
  withErrorHandling(async (ctx: { data: unknown }) => {
    const { id } = validateInput(deleteIntegrationSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    await db.delete(integrations).where(
      and(eq(integrations.id, id), eq(integrations.userId, session.user.id))
    );

    return { success: true };
  }, { operation: "deleteIntegration" })
);

// Test an integration connection
export const testIntegration = createServerFn({ method: "POST" }).handler(
  withErrorHandling(async (ctx: { data: unknown }) => {
    const { id } = validateInput(testIntegrationSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { integrations } = await import("@/database/schema/integrations");

    const session = await getAuthenticatedSession();
    const db = await getDb();

    const [integration] = await db
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, id), eq(integrations.userId, session.user.id)))
      .limit(1);

    if (!integration) throw new Error("Integration not found");

    try {
      const result = await testIntegrationConnection(integration);
      return { success: result.success, message: result.message };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : "Connection test failed",
      };
    }
  }, { operation: "testIntegration" })
);

// Helper function to test different integration types
async function testIntegrationConnection(
  integration: Integration
): Promise<{ success: boolean; message: string }> {
  try {
    let testUrl = integration.url;
    let headers: Record<string, string> = {
      "User-Agent": "AppMap-Integration/1.0",
    };

    switch (integration.type) {
      case "uptime_kuma":
        // Uptime Kuma API endpoint
        testUrl = `${integration.url}/api/status-page`;
        break;

      case "radarr":
      case "sonarr":
        // Radarr/Sonarr use API v3
        testUrl = `${integration.url}/api/v3/system/status`;
        if (integration.apiKey) {
          headers["X-Api-Key"] = integration.apiKey;
        }
        break;

      case "lidarr":
        // Lidarr uses API v1
        testUrl = `${integration.url}/api/v1/system/status`;
        if (integration.apiKey) {
          headers["X-Api-Key"] = integration.apiKey;
        }
        break;

      case "jellyfin":
        // Jellyfin system info endpoint
        testUrl = `${integration.url}/System/Info/Public`;
        break;

      case "docker":
        // Docker API version endpoint
        testUrl = `${integration.url}/version`;
        break;

      case "proxmox":
        // Proxmox API version
        testUrl = `${integration.url}/api2/json/version`;
        // Proxmox uses API token format: PVEAPIToken=USER@REALM!TOKENID=SECRET
        if (integration.apiKey && integration.username) {
          headers["Authorization"] = `PVEAPIToken=${integration.username}=${integration.apiKey}`;
        } else if (integration.apiKey) {
          // If only apiKey is provided, assume it's the full token
          headers["Authorization"] = `PVEAPIToken=${integration.apiKey}`;
        }
        break;

      case "portainer":
        // Portainer API status
        testUrl = `${integration.url}/api/status`;
        break;

      case "glances":
        // Glances API version/status
        testUrl = `${integration.url}/api/3/version`;
        if (integration.password) {
          // Glances uses HTTP Basic Auth if password is set
          const authStr = integration.username
            ? `${integration.username}:${integration.password}`
            : `glances:${integration.password}`;
          headers["Authorization"] = `Basic ${btoa(authStr)}`;
        }
        break;

      case "truenas":
        // TrueNAS Scale REST API
        testUrl = `${integration.url}/api/v2.0/system/info`;
        if (integration.apiKey) {
          headers["Authorization"] = `Bearer ${integration.apiKey}`;
        }
        break;

      case "home_assistant":
        // Returns {"message":"API running."} when the long-lived token is valid
        testUrl = `${integration.url}/api/`;
        if (integration.apiKey) {
          headers["Authorization"] = `Bearer ${integration.apiKey}`;
        }
        break;

      case "omni_chat":
        // 200 with the open sessions when the admin token is right, 401 otherwise
        testUrl = `${integration.url}/api/admin/sessions`;
        if (integration.apiKey) {
          headers["X-Admin-Token"] = integration.apiKey;
        }
        break;

      default:
        // Generic HTTP check
        break;
    }

    // Dynamically import fetchWithTimeout to avoid bundling undici on client
    const { fetchWithTimeout } = await import("./integration-client.server");

    // Use fetchWithTimeout utility for consistent timeout handling
    const response = await fetchWithTimeout(testUrl, {
      method: "GET",
      headers,
      timeout: 10000,
      allowInsecure: integration.allowInsecure || false,
    });

    if (response.ok) {
      return { success: true, message: "Connection successful" };
    } else {
      return {
        success: false,
        message: `HTTP ${response.status}: ${response.statusText}`,
      };
    }
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Connection failed",
    };
  }
}
