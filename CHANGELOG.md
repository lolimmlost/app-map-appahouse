# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Design
- New look: the AppaHouse glass design shared with aidj. Panels, widgets and
  the app table are frosted glass over a soft violet and cyan glow; menus,
  dialogs and sheets float as glass; buttons, chips, tabs and nav items are
  pills; the selected view, tab or chip is a solid pill.
- The header is a frosted bar and now shows which page you are on.
- Type: Inter for text, Plus Jakarta Sans for titles, JetBrains Mono for
  numbers, ports and labels, bundled with the app.
- The default theme preset is now "AppaHouse": aidj's neutrals with a cyan
  accent. Other presets and custom colours still work.
- Motion: one soft easing curve, press feedback on buttons, a small lift on
  clickable cards, and reduced motion respected everywhere.
- See `docs/design.md` for the rules.

### Added
- Sentry error monitoring (#67) for the server and the browser, with
  tracing, logs and error-only session replays (text masked). Off unless
  `SENTRY_DSN` / `VITE_SENTRY_DSN` are set. Cookies, auth headers, request
  bodies and `token`/`key`/`api_key`/`code`/`password` query values are
  scrubbed; redirects, not-found and 4xx errors are not reported. Source maps
  upload only when `SENTRY_AUTH_TOKEN` is set at build time.

### Dependencies
- TanStack Start 1.145 -> 1.170 (Router 1.171), with Vite 8, Vitest 5 and
  Nitro 3 (`nitro/vite`), which Start now requires; the Nitro 2 Vite plugin is
  gone. Server functions now get TanStack's CSRF check (same-origin requests
  only). The graceful shutdown window stays 30 s through
  `SERVER_SHUTDOWN_TIMEOUT`.

### Database migrations
- The Docker image now applies database migrations when it starts, before the
  server listens. A failed migration stops the container. Set
  `MIGRATE_ON_START=false` to skip this.
- The schema starts again from one baseline migration, `0000_baseline`. An
  existing database (built with `db:push`, or by the old hand-written
  migrations) is checked against it: if every
  table, column and enum value is there, the baseline is recorded as applied;
  if not, the migrator stops and lists what is missing.
- `drizzle/meta` is now committed, so `db:generate` builds on the last
  migration. The old hand-written SQL files moved to `drizzle/legacy/` and are
  no longer applied.
- Added `npm run db:migrate`. `db:push` is for local development only.

### Health checks
- Health checks now run on the server: every enabled app is checked about once
  per its TTL whether or not anyone has the dashboard open, so uptime history,
  alerts and status pages no longer have gaps. Set `HEALTH_RUNNER_ENABLED=false`
  to turn this off. Checks of one app that overlap (two tabs, or a tab and the
  server) now share one request.

## [1.0.1] - 2026-12-11

### Security
- **Sign-up closes after the first account** ([GHSA-g95h-97mx-prwg](https://github.com/lolimmlost/app-map-appahouse/security/advisories/GHSA-g95h-97mx-prwg), high).
  Email/password sign-up was open to anyone who could reach the instance.
  Set `ALLOW_SIGNUP=true` to keep it open. The LAN scan in Discover Services
  now runs only for instance admins (`ADMIN_EMAILS`, or the oldest account).
- **Integration secrets are encrypted at rest and stay on the server**
  ([GHSA-rgm4-ph4f-9x36](https://github.com/lolimmlost/app-map-appahouse/security/advisories/GHSA-rgm4-ph4f-9x36), medium).
  API keys and passwords use AES-256-GCM, keyed by `INTEGRATION_ENCRYPTION_KEY`
  (or derived from `BETTER_AUTH_SECRET`). Existing values are encrypted on the
  first signed-in request. The browser gets `hasApiKey`/`hasPassword` flags;
  leave a field blank on edit to keep the saved value. **Set
  `INTEGRATION_ENCRYPTION_KEY` before upgrading** if you want a dedicated key:
  changing the key in use later makes saved secrets unreadable.
- **Server functions ignore owner and parent fields from the client**
  ([GHSA-pc9g-7j32-xh67](https://github.com/lolimmlost/app-map-appahouse/security/advisories/GHSA-pc9g-7j32-xh67), medium).
  Updates can no longer move a row to another account or attach apps to
  another user's status page.

### CI
- Added a CI workflow: typecheck and Biome (blocking only new errors against
  a committed baseline), unit tests, build, dependency audit (not blocking yet)
  and a gitleaks secret scan.
- Added the missing `tests/setup.ts` and removed coverage thresholds that were
  never enforced.

### Configuration
- Server env vars are validated with a zod schema; a missing or invalid value
  fails with a clear list of problems. Production refuses the placeholder
  `BETTER_AUTH_SECRET`.
- `docker-compose.yml` no longer defaults `BETTER_AUTH_SECRET`; Compose stops
  with an error if it isn't set.

### Data integrity
- Creating or updating an app with tags, bulk tag updates, and creating or
  updating a status page with its apps now run in one transaction, so a failed
  step no longer leaves an app without its tags or an empty status page.

### Alerts
- Alert rules now run after each stored health check, so status change,
  consecutive failure and response time alerts fire and send their
  notifications. Health checks still run only while the dashboard is open, so
  alerts do too until checks run on the server.
- A forced health refresh no longer clears the cached result first, so it keeps
  the previous status and failure count that alerts compare against.

### Operations
- Added `GET /api/health`, which needs no sign-in. It returns 200 when the
  database answers and 503 when it doesn't, with the app version and no error
  text.
- `/api/v1/status` now reports the version from `package.json` (now `1.0.0`)
  instead of a hard-coded value.
- On SIGTERM or SIGINT the server now closes the database pool after Nitro
  finishes in-flight requests.
- `/api/v1` no longer sends raw error text with a 500; the error is logged.

### Documentation
- Added a **`docs/`** guide set: quick start, configuration reference, deployment
  (Docker / Compose / Coolify), Authentik SSO (admin UI + API), and an FAQ.
- Added **`CONTRIBUTING.md`** and linked the guides from the README and the issue
  chooser.

## [1.0.0] - 2026-08-18

First stable release — a self-hosted app dashboard and ops console for the
homelab.

### Authentication
- Email/password auth via Better Auth, with an account settings view.
- **Authentik SSO (OIDC)** as an optional sign-in method via Better Auth
  `genericOAuth`, gated behind `VITE_AUTHENTIK_ENABLED` so it's off unless
  configured. Signing in with Authentik links to an existing account by email,
  and lands you on the dashboard.

### Apps & dashboard
- App cards with separate **local and remote URLs**, health status, and quick
  actions; grid **and** table (porttracker-style) views with a toggle.
- **Drag-and-drop reordering** for apps and widgets.
- Pinned-apps **quick links bar**, bulk actions, and a share dialog.
- **Service auto-discovery** and right-click context menus.
- **Dependency graph** view for visualizing relationships between apps.
- Ops-console shell with a left system sidebar and cross-dashboard filters.

### Widgets
- System stats (CPU / RAM / disk), Weather, Docker containers, TrueNAS,
  Uptime Kuma, Jellyfin, and *arr service widgets.
- Widget **resizing** and responsive grid layout; denser, more scannable
  panels with monospaced stat values.

### Integrations & search
- **SearXNG** search integration with a web-search escape hatch in the command
  palette.
- Configurable **link groups** / quick links.
- HTTP/HTTPS toggle for integration URLs.

### Analytics & status
- Analytics page brought into the ops-console visual language.
- Status pages support.

### Platform & deployment
- **Docker / Coolify** deployment (multi-stage build, Nitro server output).
- Zod validation on server functions; Dependabot for dependency updates.
- Command palette, "What's new" changelog surface, light/dark + custom themes,
  and broad mobile-responsiveness work.

[Unreleased]: https://github.com/lolimmlost/app-map-appahouse/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/lolimmlost/app-map-appahouse/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/lolimmlost/app-map-appahouse/releases/tag/v1.0.0
