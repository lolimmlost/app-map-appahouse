# syntax=docker/dockerfile:1
# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build-time public flags (baked into the client bundle by Vite).
# Coolify passes "Build Variable" env vars as --build-arg; they must be declared
# as ARG and re-exported as ENV so `vite build` can read import.meta.env.*.
ARG VITE_AUTHENTIK_ENABLED
ENV VITE_AUTHENTIK_ENABLED=$VITE_AUTHENTIK_ENABLED
# Browser Sentry DSN (public; unset = browser reporting off).
ARG VITE_SENTRY_DSN
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN

# Sentry source map upload and release (all optional). ARG only, so the token
# is visible to `npm run build` but not saved in the image's environment.
# SOURCE_COMMIT comes from Coolify when "Include Source Commit in Build" is on.
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG SOURCE_COMMIT

# Build the application
# SENTRY_AUTH_TOKEN is never an ARG or ENV here. On Coolify, turn on "Use
# Docker Build Secrets": Coolify then passes every build variable, the token
# included, as a BuildKit secret mounted on each RUN, so it exists only while
# the RUN runs and is in no layer and no build history. This RUN has no secret
# mount of its own on purpose: Coolify skips a RUN that has one, which would
# leave VITE_SENTRY_DSN and the other build variables empty.
RUN npm run build

# Production stage
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
# How long Nitro waits for in-flight requests on SIGTERM before it runs the
# shutdown hooks (seconds). Nitro 3 defaults to 5; Nitro 2 waited 30.
ENV SERVER_SHUTDOWN_TIMEOUT=30

# Copy built application (Nitro bundles its own node_modules) and the
# migrations that docker-entrypoint.sh applies before the server starts
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/drizzle ./drizzle
COPY docker-entrypoint.sh ./docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
