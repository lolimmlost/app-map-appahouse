# Spike: iOS wrapper + Home Screen health widget

Branch `spike/ios-widget`. Prototype and findings, not production.

**Goal.** An iOS app for App Map:

1. a Capacitor shell that loads the live site, and
2. a Home Screen widget (WidgetKit, small and medium) with "74 up / 2 down",
   the down apps' names, and when it was last checked. Tapping opens the app on
   the right page.

**What's in the branch**

| Piece | Where | Verified? |
|-------|-------|-----------|
| `GET /api/v1/health/summary` | `src/routes/api/v1/$.ts`, `src/lib/server/health-summary.server.ts` | Unit + handler tests (13) pass |
| Capacitor 9 shell config | `mobile/capacitor.config.ts`, `mobile/package.json` + lockfile | Config typechecks; `cap config` and `cap add ios` run on Linux (Node 24) in a scratch copy; `npm audit` clean |
| Widget + app Swift | `mobile/ios-widget/` | **Not compiled** (no Xcode on Linux) |
| Mac build steps | `mobile/README.md` | Not run |

## Architecture

```
┌──────────────────────── iPhone ────────────────────────┐
│                                                        │
│  App Map.app (com.appahouse.appmap)                    │
│  ┌──────────────────────────────────────────────────┐  │
│  │ Capacitor shell: WKWebView ── server.url ────────┼──┼──► https://<appmap host>/  (SSR, Better Auth cookies)
│  │ App.swift: appmap:// links, setup sheet          │  │
│  │ WidgetSetupView: server URL + API key            │  │
│  └─────────────┬────────────────────────────────────┘  │
│                │ writes key (Keychain, access group =   │
│                │ App Group), server URL + last summary  │
│                ▼ (App Group UserDefaults)               │
│   ┌──────────────────────────────┐                     │
│   │ group.com.appahouse.appmap   │                     │
│   └──────────────▲───────────────┘                     │
│                  │ reads                                │
│  AppMapWidgetExtension (com.appahouse.appmap.widget)    │
│  ┌──────────────────────────────────────────────────┐  │
│  │ TimelineProvider ── GET /api/v1/health/summary ──┼──┼──► Authorization: Bearer apmap_… (read:health)
│  │ small / medium views, widgetURL / Link           │  │
│  └──────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────┘

Server: health-runner keeps health_cache fresh ─► summary endpoint reads
apps + health_cache for the key's user, no live checks.
```

The shell has no bundled web code. The WebView's origin is the App Map host
itself, so Better Auth cookies, CSRF and `TRUSTED_ORIGINS` behave as in Safari.
The only native code is what the web can't do: the widget, and a small native
screen to store its key.

## Data flow

```
WidgetKit asks for a timeline
  └─ HealthProvider.getTimeline
       ├─ SettingsStore.api()  → nil? ─► entry(.notConfigured) ─► "Set up widget", tap → appmap://widget-setup
       ├─ GET {serverURL}/api/v1/health/summary?limit=6
       │     200 ─► SnapshotCache.save ─► entry(summary)                 next reload: 30 min (all up) / 15 min (any down)
       │     401/403 ─► entry(cached summary, .unauthorized) ─► "Key rejected" or stale numbers, tap → setup
       │     other / offline ─► entry(cached summary, .unreachable) ─► last numbers + orange age label   next: 15 min
       └─ Timeline([entry], policy: .after(next))

App comes to foreground ─► WidgetCenter.reloadTimelines(ofKind:)   (free, not budgeted)
Setup "Test and save"   ─► fetch once ─► save key + URL + snapshot ─► reloadTimelines
Widget tap              ─► appmap://open?path=/            ─► ShellNavigator loads serverURL + path
Medium row tap          ─► appmap://open?path=/?app=<id>
```

### The summary endpoint

`GET /api/v1/health/summary` (scope `read:health`, `admin` also works), added
inside the existing v1 router before `/health/:appId`. App ids are UUIDs, so
`summary` can't collide with one.

```json
{
  "data": {
    "monitored": 76, "up": 74, "down": 2, "unknown": 0,
    "downApps": [{ "id": "…", "name": "Sonarr", "lastChecked": "2026-12-19T11:55:00.000Z", "error": "ECONNREFUSED" }],
    "downAppsTruncated": false,
    "lastChecked": "2026-12-19T11:55:00.000Z",
    "generatedAt": "2026-12-19T12:00:00.000Z"
  }
}
```

- Counts only apps with `healthCheckEnabled`. Apps without checks would
  otherwise show as permanent "unknown". (`GET /health` counts all apps; the
  summary deliberately differs.)
- Monitored apps with no cache row yet count as `unknown`.
- `?limit=` caps `downApps` (default 10, max 50, `0` allowed); `down` is always
  the full count. Errors are cut to 120 chars. `Cache-Control: no-store`.
- Reads `health_cache` only. It never triggers checks, so a widget can't make
  the server probe every service.
- Two narrow queries (selected columns only). Cheap enough to call every few
  minutes.

Why a new endpoint instead of `GET /health`: `/health` returns every app row
(76+ objects with errors and response times) when the widget needs five
numbers and a few names. The summary is also a stable contract for other small
clients (a watch complication, a menu-bar app, Home Assistant).

## Recommended widget data path: the widget fetches the API itself

Two options were evaluated.

**A. Widget fetches `/api/v1/health/summary` in its timeline provider (chosen).**

- Works when the app hasn't been opened in days. Most of the time the shell
  is not running, and the widget is the point.
- Refresh is owned by WidgetKit's budget, independent of the app.
- No web ↔ native bridge, no change to the web app, no Capacitor plugin.
- Reuses the existing API key auth with a key scoped to `read:health` only.
  A leaked key can read health status and app names, nothing else, and can be
  disabled in the UI.

**B. The Capacitor app writes a snapshot into the App Group for the widget.**

- Data only updates when the app runs. iOS gives background app refresh to apps
  people use, and a wrapper that's opened rarely gets very little. The widget
  would be stale most of the time.
- Needs a JS → native bridge (a custom plugin) and web code to call it, so the
  web app gains mobile-only code.
- Its one advantage, no separate key (it could use the session), doesn't hold
  up: the widget can't use the WebView's cookies, so it would still need its own
  credential to refresh.

**Hybrid used here:** A, plus the app pokes the widget
(`reloadTimelines`) whenever it comes to the foreground, and the setup screen
seeds the cache. The widget caches its last good summary in the App Group so it
can show stale numbers when offline.

## Auth and key handling

- The user creates a key in the existing **API Keys** page with only
  `read:health`. No new auth, no new scope.
- The key is entered once in the native setup sheet (`appmap://widget-setup`),
  tested against the summary endpoint, then stored in the **Keychain** with
  `kSecAttrAccessGroup = group.com.appahouse.appmap` (an App Group can be used
  as a keychain access group, so one entitlement covers both targets) and
  `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (the widget refreshes
  while locked; not synced to iCloud or restored to another phone).
- Server URL and the cached summary are not secret and go in App Group
  `UserDefaults`.
- The key never goes into a URL, a log, the WebView, or the repo.
- Rate limits: default 60/min, 1000/hour per key. The widget makes about 50-100
  calls a day.
- Revocation: disable the key in the web UI. The widget shows "Key rejected"
  and its tap opens setup.

Considered and rejected for the spike: making the web app hand the key to
native (e.g. a "Send to iPhone widget" button that opens
`appmap://widget-setup#key=…` after creating a key). Nicer UX, but it adds
web-side mobile code. Worth doing in a real version (see below).

## Refresh strategy

- WidgetKit gives a widget roughly 40-70 reloads a day, more for widgets the
  user looks at often. `policy: .after(date)` is a hint, not a timer.
- The provider asks for 30 min when all is up, 15 min when anything is down or
  the last fetch failed, 60 min when not configured. 15 min is the practical
  floor.
- Between reloads the "checked … ago" label counts on its own
  (`Text(date, style: .relative)`), so freshness is always honest.
- Stale display: on any failure the widget shows the last good numbers with an
  orange `wifi.slash` (unreachable) or `key.slash` (rejected) marker and their
  age. It never shows stale data as fresh.
- `lastChecked` shown is the server's newest health check, not when the phone
  fetched. If the health runner itself stops, the age grows and shows it.
- Reloads triggered while the app is in the foreground are not budgeted.

### Later, optional: push-triggered reload (documented only)

For "tell me within a minute that Sonarr died":

1. App registers for remote notifications and sends its APNs device token to
   App Map (new authenticated endpoint, stored per user).
2. When the health runner sees a status change (it already drives alerts),
   App Map sends a push via APNs (token-based auth, `.p8` key from a paid
   developer account).
3. Before iOS 26 a push could not reach a widget directly. Options:
   - a background (`content-available`) push wakes the **app**, which calls
     `WidgetCenter.reloadTimelines`. Background pushes are throttled heavily
     and dropped if the user force-quit the app, so this is best effort.
   - **WidgetKit push updates** (iOS 26: widgets can receive pushes through a
     `WidgetPushHandler` and APNs push type `widgets`). Check the current docs
     when building this. It is the clean answer if available.
   - Fallback: a visible alert notification (App Map already has alert
     channels; ntfy, Pushover etc. may already cover this).
4. Needs: paid account, APNs key in server config (secret), device token
   storage, and a sender in `notification-delivery.server.ts`.

## Deep links

- Whole widget → `appmap://open?path=/` → `ShellNavigator` loads
  `serverURL + path` in the WebView. `path` must start with a single `/`, so a
  crafted link can't point the WebView at another site.
- Medium widget rows → `appmap://open?path=/?app=<id>`. The web app has no
  per-app page or search param today; it lands on the dashboard. See open
  questions.
- Unconfigured / rejected → `appmap://widget-setup`.
- Cold start: if the WebView isn't ready yet, the path is kept and retried for
  about 5 s.

## Open questions for you

1. **Public hostname.** `capacitor.config.ts` defaults to
   `https://appmap.appahouse.com` (from a comment in `auth.server.ts`). Is that
   the production host, and is it reachable from the phone off-LAN?
2. **Is it behind Cloudflare Access / Authentik forward-auth?** If any proxy
   in front of App Map requires a browser login, the widget's plain `Bearer`
   request will be blocked. `/api/v1/*` would need a bypass rule, or a
   service token header added to the widget.
3. **SSO in the shell.** If sign-in redirects to Authentik on another host, add
   it to `server.allowNavigation`, or the login opens in Safari and the cookie
   lands in the wrong place.
4. **Apple Developer account.** App Groups likely need the paid program (see
   Risks). Do you have one, or should the next step be the AppIntent fallback?
5. **Per-app landing page.** What should tapping "Sonarr" in the widget open?
   Options: dashboard filtered to down apps, open the app's edit dialog, or
   open the service's own URL (`remoteUrl`) directly in Safari. Supporting
   `/?app=<id>` (scroll to and highlight) in `src/routes/index.tsx` is small.
6. **What counts.** Should "unknown" (enabled but never checked) be shown in
   the small widget? Should apps without health checks appear at all?
   Currently: excluded.
7. **Multiple users / servers.** One server + one key per device for now.
   Worth supporting more?

## Effort estimate for a real version

Assumes a paid developer account and a Mac with Xcode.

| Work | Estimate |
|------|----------|
| First Xcode build, fix compile issues, widget target wiring, commit `ios/` | 0.5-1 day |
| Device testing: lock-screen refresh, offline, key revoke, cold-start deep link | 0.5 day |
| Web: `?app=<id>` highlight on dashboard; "Set up iPhone widget" button on API Keys page that opens `appmap://widget-setup` and passes a fresh read:health key | 1 day |
| App icon, launch screen, display name, dark mode polish of the widget | 0.5 day |
| Lock Screen widgets (`accessoryCircular`/`accessoryRectangular`) and AppIntent "refresh" button | 0.5-1 day |
| TestFlight pipeline (archive + upload; optionally fastlane on osx-2) | 0.5-1 day |
| Optional: push-triggered reloads (APNs, token storage, sender) | 2-3 days |

**About 3-5 days** without push, **5-8 days** with it.

## Risks

- **Swift not compiled.** Written against iOS 17 SDK APIs from memory and the
  Capacitor 9 sources in `mobile/node_modules`. Expect small fixes.
- **App Groups on a free account.** Personal teams have historically been
  refused the App Groups capability. Without it the app and widget can't share
  the Keychain item or cache. Fallback: an AppIntent-configured widget where
  the URL and key are entered in "Edit Widget" (stored with the widget's
  configuration by the system, not the Keychain), with the cache in the
  widget's own container. Workable for personal use, weaker storage.
- **Free-account certs expire every 7 days.** The app and widget stop launching
  until rebuilt. Paid account + TestFlight removes this (90-day builds).
- **Proxy auth in front of the server** (question 2) would block the widget
  entirely.
- **WidgetKit budget.** Refresh timing is up to iOS. Never rely on the widget
  for timely alerting; that's what the existing alert channels are for.
- **Key exposure.** A `read:health` key reveals app names and their up/down
  state. Scoped, revocable, device-only Keychain storage. Acceptable.
- **App Store guideline 4.2** (minimum functionality / repackaged websites)
  would likely reject a web-view shell in public App Store review. Irrelevant
  for personal device builds and internal TestFlight testers; external
  TestFlight groups go through a lighter beta review.
- **Server version skew.** The widget needs a server with this endpoint. Older
  servers return 404 and the setup screen says so.
- **Unrelated, known:** main's Docker image currently fails at runtime with
  `Cannot find module 'pg-types'` (fix pending in its own PR:
  `traceDeps: ["pg"]` in `vite.config.ts`). Not included here; this spike did
  not run a server.
