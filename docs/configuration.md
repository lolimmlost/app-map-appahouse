# Configuration reference

All configuration is through environment variables. Copy [`.env.example`](../.env.example)
to `.env` and fill it in. In production, set these on your host (Coolify, Docker,
systemd, etc.) rather than shipping a `.env` file.

## Environment variables

The server checks these against a schema (`src/env/server.ts`) the first time it
needs them and stops with a list of every problem if something is missing or
invalid. In production it also refuses the placeholder `BETTER_AUTH_SECRET`
from old compose files.

| Variable | Required | Kind | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | runtime | PostgreSQL connection string, e.g. `postgresql://user:pass@host:5432/db`. |
| `BETTER_AUTH_SECRET` | ✅ | runtime (secret) | Signs and encrypts sessions. Use a long random value; **rotating it logs everyone out.** |
| `INTEGRATION_ENCRYPTION_KEY` | — | runtime (secret) | Encrypts integration API keys and passwords in the database (AES-256-GCM), at least 32 characters. Unset = derived from `BETTER_AUTH_SECRET`. **Changing the key in use makes saved integration secrets unreadable**; re-enter them after a change. Existing plaintext values are encrypted on first start. |
| `BETTER_AUTH_URL` | prod | runtime | Public origin used to build auth redirect/callback URLs, e.g. `https://appmap.example.com`. Falls back to `http://localhost:4175`. |
| `TRUSTED_ORIGINS` | prod | runtime | Comma-separated origins allowed to make authenticated requests (LAN + public domain). e.g. `https://appmap.example.com,http://10.0.0.5:4175`. |
| `AUTHENTIK_CLIENT_ID` | SSO | runtime | OAuth2 client ID from your Authentik provider. |
| `AUTHENTIK_CLIENT_SECRET` | SSO | runtime (secret) | OAuth2 client secret from your Authentik provider. |
| `AUTHENTIK_DISCOVERY_URL` | SSO | runtime | `https://<authentik-host>/application/o/<app-slug>/.well-known/openid-configuration`. |
| `VITE_AUTHENTIK_ENABLED` | SSO | **build** | Set to `"true"` to render the "Sign in with Authentik" button. Inlined at build time — see the warning below. |
| `DISCOVERY_NETWORKS` | — | runtime | Comma-separated IPv4 CIDRs or IPs (between /22 and /32) that **Discover Services** scans for web UIs, e.g. `10.0.0.0/24`. Unset = no LAN scan. The server must be able to reach these hosts (on Docker, the default bridge network can). |
| `ALLOW_SIGNUP` | — | runtime | Email/password sign-up is open only until the first account exists. Set to `"true"` to keep it open for everyone who can reach the instance. |
| `ADMIN_EMAILS` | — | runtime | Comma-separated emails of instance admins. Only admins get the LAN scan in **Discover Services**. Unset = the oldest account is the admin. |
| `HEALTH_RUNNER_ENABLED` | — | runtime | The server checks every app that has health checks on, about once per the app's TTL, even when no one has the dashboard open. Set to `"false"` to turn that off, so checks only run while the dashboard is open. If you run more than one instance, only one runs the checks at a time. |
| `PORT` | — | runtime | Port the production server listens on. Defaults to `3000`. |
| `NODE_ENV` | — | runtime | `production` in deployed environments; set automatically in most hosts. |

### Runtime vs. build variables ⚠️

There are two kinds of variables and they are **not interchangeable**:

- **Runtime** variables (everything except `VITE_*`) are read when the server
  starts. Changing one only needs a **restart**.
- **Build** variables — anything starting with `VITE_` — are read by Vite during
  `npm run build` and **baked into the client JavaScript bundle**. They cannot be
  changed at runtime. Changing one needs a full **rebuild**.

The single most common SSO mistake is setting `VITE_AUTHENTIK_ENABLED=true` as a
runtime-only variable and wondering why the login button never appears. If you use
Docker or Coolify, it must be passed as a **build argument** — see the
[deployment guide](./deployment.md#build-time-flags).

## Minimal local `.env`

```bash
DATABASE_URL="postgresql://appmap:appmap@localhost:5432/appmap"
BETTER_AUTH_SECRET="<openssl rand -base64 32>"
```

## Minimal production `.env`

```bash
DATABASE_URL="postgresql://appmap:strongpass@db:5432/appmap"
BETTER_AUTH_SECRET="<a long random secret>"
BETTER_AUTH_URL="https://appmap.example.com"
TRUSTED_ORIGINS="https://appmap.example.com"
PORT="3000"
```

Add the `AUTHENTIK_*` + `VITE_AUTHENTIK_ENABLED` block only if you want SSO
(see the [Authentik guide](./authentik-sso.md)).

## Database & migrations

The schema lives in `src/database/schema`; migrations live in `drizzle/`.

The Docker image applies pending migrations every time it starts, before the
server listens (`docker-entrypoint.sh`). If a migration fails, the container
exits and the old version keeps running. Set `MIGRATE_ON_START=false` to skip
this and run migrations yourself.

```bash
npm run db:generate    # after changing the schema: write a migration and commit it
npm run db:migrate     # apply pending migrations to DATABASE_URL
npm run db:push        # local development only: sync a throwaway database
```

Don't use `db:push` against production. It changes the database without
recording a migration, so the next deploy can't tell what is applied.

**Databases created with `db:push`.** The first migration, `0000_baseline`, is
the whole schema as of December 2026. When the migrator finds an existing
database with no migration history, it checks that every table, column and enum
value in that baseline exists. If they all do, it records the baseline as
applied and carries on. If anything is missing, it stops and lists what is
missing, so you can fix the database (or restore a backup) before deploying.
Take a `pg_dump` before the first deploy that includes this change.

The old hand-written SQL files are kept in `drizzle/legacy/` for reference. They
are not applied.

| Variable | Default | Purpose |
|---|---|---|
| `MIGRATE_ON_START` | `true` | Set to `false` to skip migrations when the container starts |
| `MIGRATIONS_FOLDER` | `./drizzle` | Where `db:migrate` looks for migrations |

**Troubleshooting**

- *Connection errors* — verify `DATABASE_URL`, network access to the host, and that
  the database is running.
- *Permission errors* — the database user needs `CREATE TABLE`, `CREATE TYPE`, and
  `CREATE INDEX`.
- *"Migrations: up to date"* — nothing to apply.
- *"doesn't match the baseline. Missing: …"* — the database was built by hand or
  by an older `db:push` and lacks the listed items. Add them (or restore a
  backup), then deploy again.
