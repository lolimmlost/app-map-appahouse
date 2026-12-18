/**
 * Server environment, validated with zod. Read config through getServerEnv()
 * instead of process.env so a missing or bad value fails loudly with a clear
 * message instead of surfacing later as an undefined.
 */
import { z } from "zod"

const PLACEHOLDER_SECRETS = new Set(["change-me-in-production"])

const csv = z
    .string()
    .optional()
    .transform((value) =>
        (value ?? "")
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
    )

const optional = z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)

/**
 * Sentry settings. Every one is optional: with no SENTRY_DSN the server SDK
 * never starts. Kept apart so the Sentry init can read them without the
 * required app settings (and before the rest of the env is checked).
 */
export const sentryEnvShape = {
    // Runtime. Server-side DSN; unset = Sentry off on the server.
    SENTRY_DSN: optional,
    // Set by Coolify to the deployed commit; used as the Sentry release.
    SOURCE_COMMIT: optional,
    // Build-time only, for the source map upload. No token = no upload.
    SENTRY_AUTH_TOKEN: optional,
    SENTRY_ORG: optional,
    SENTRY_PROJECT: optional
}

const sentryEnvSchema = z.object({
    NODE_ENV: optional,
    ...sentryEnvShape
})

export type SentryEnv = z.infer<typeof sentryEnvSchema>

/** Parse only the Sentry settings. Never throws: every field is optional. */
export function parseSentryEnv(
    raw: Record<string, string | undefined>
): SentryEnv {
    const result = sentryEnvSchema.safeParse(raw)
    return result.success ? result.data : {}
}

export const serverEnvSchema = z
    .object({
        NODE_ENV: z
            .enum(["development", "production", "test"])
            .default("development"),
        DATABASE_URL: z
            .string({ required_error: "DATABASE_URL is required" })
            .regex(
                /^postgres(ql)?:\/\/.+/i,
                "DATABASE_URL must be a postgres:// or postgresql:// URL"
            ),
        BETTER_AUTH_SECRET: z
            .string({ required_error: "BETTER_AUTH_SECRET is required" })
            .min(1, "BETTER_AUTH_SECRET is required"),
        // Key for integration secrets at rest. Unset = derived from BETTER_AUTH_SECRET.
        INTEGRATION_ENCRYPTION_KEY: z
            .string()
            .optional()
            .transform((value) => value?.trim() || undefined)
            .refine(
                (value) => value === undefined || value.length >= 32,
                "INTEGRATION_ENCRYPTION_KEY must be at least 32 characters"
            ),
        BETTER_AUTH_URL: z
            .string()
            .url("BETTER_AUTH_URL must be a full URL")
            .default("http://localhost:4175"),
        TRUSTED_ORIGINS: csv,
        AUTHENTIK_CLIENT_ID: optional,
        AUTHENTIK_CLIENT_SECRET: optional,
        AUTHENTIK_DISCOVERY_URL: optional,
        DISCOVERY_NETWORKS: csv,
        // Email/password sign-up closes once the first account exists unless this is "true".
        ALLOW_SIGNUP: z
            .string()
            .optional()
            .transform((value) => value?.trim().toLowerCase() === "true"),
        // Instance admins (may run the LAN scan). Unset = the oldest account.
        ADMIN_EMAILS: csv.transform((emails) =>
            emails.map((email) => email.toLowerCase())
        ),
        HEALTH_RUNNER_ENABLED: z
            .string()
            .optional()
            .transform((value) => value?.trim().toLowerCase() !== "false"),
        ...sentryEnvShape
    })
    .superRefine((env, ctx) => {
        if (
            env.NODE_ENV === "production" &&
            PLACEHOLDER_SECRETS.has(env.BETTER_AUTH_SECRET)
        ) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["BETTER_AUTH_SECRET"],
                message:
                    "BETTER_AUTH_SECRET is still the placeholder value; set a long random secret"
            })
        }
    })

export type ServerEnv = z.infer<typeof serverEnvSchema>

export class EnvError extends Error {}

/** Parse an env object; throws EnvError listing every problem at once. */
export function parseServerEnv(
    raw: Record<string, string | undefined>
): ServerEnv {
    const result = serverEnvSchema.safeParse(raw)
    if (!result.success) {
        const problems = result.error.issues
            .map((issue) => `  - ${issue.message}`)
            .join("\n")
        throw new EnvError(`Invalid server configuration:\n${problems}`)
    }
    return result.data
}

let cached: ServerEnv | undefined

export function getServerEnv(): ServerEnv {
    cached ??= parseServerEnv(process.env)
    return cached
}
