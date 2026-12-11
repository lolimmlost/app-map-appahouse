import { serverOnly$ } from "vite-env-only/macros";
import { betterAuth, type BetterAuthPlugin } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { genericOAuth } from "better-auth/plugins"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { count } from "drizzle-orm"

import { db } from "@/database/db.server"
import * as schema from "@/database/schema"
import { getServerEnv } from "@/env/server"

// Ensure this module is never imported on the client
const _serverOnly = serverOnly$(true);

const env = getServerEnv();

// Trusted origins come from TRUSTED_ORIGINS (comma-separated)
// e.g. TRUSTED_ORIGINS=https://appmap.appahouse.com,http://localhost:4175
const trustedOrigins = env.TRUSTED_ORIGINS;

// Optional Authentik (OIDC) SSO via Better Auth's genericOAuth plugin.
// Enabled only when all three env vars are present, so email/password-only
// deployments keep working without any Authentik config.
// Redirect URI to register in Authentik (strict): ${BETTER_AUTH_URL}/api/auth/oauth2/callback/authentik
const plugins: BetterAuthPlugin[] = [];
const authentikClientId = env.AUTHENTIK_CLIENT_ID;
const authentikClientSecret = env.AUTHENTIK_CLIENT_SECRET;
const authentikDiscoveryUrl = env.AUTHENTIK_DISCOVERY_URL;
if (authentikClientId && authentikClientSecret && authentikDiscoveryUrl) {
    plugins.push(
        genericOAuth({
            config: [
                {
                    providerId: "authentik",
                    clientId: authentikClientId,
                    clientSecret: authentikClientSecret,
                    discoveryUrl: authentikDiscoveryUrl,
                    scopes: ["openid", "email", "profile"],
                },
            ],
        })
    );
}

export const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins,
    database: drizzleAdapter(db, {
        provider: "pg",
        usePlural: true,
        schema
    }),
    emailAndPassword: {
        enabled: true
    },
    hooks: {
        // Email/password sign-up is open only until the first account exists,
        // unless ALLOW_SIGNUP=true. Read at request time so the first account
        // can still be created on a fresh install.
        before: createAuthMiddleware(async (ctx) => {
            if (ctx.path !== "/sign-up/email" || env.ALLOW_SIGNUP) return
            const [{ value: userCount }] = await db
                .select({ value: count() })
                .from(schema.users)
            if (userCount > 0) {
                throw new APIError("FORBIDDEN", {
                    message: "Sign-up is closed on this instance"
                })
            }
        })
    },
    plugins
})
