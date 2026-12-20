# App Map iOS shell + Home Screen widget (SPIKE)

A thin Capacitor shell that loads the live App Map site in a WKWebView
(`server.url`), plus a WidgetKit extension that shows service health on the
Home Screen. Design notes, data flow and open questions:
[`docs/spike-ios-widget.md`](../docs/spike-ios-widget.md).

**Status: not compiled.** Everything here was written on Linux. The Swift has
not been through Xcode yet; expect a few small compile fixes on the first build.

## Why a separate package

All Capacitor tooling lives in `mobile/package.json` with its own lockfile. The
web app's root `package.json` must never depend on `@capacitor/*`: in the aidj
spike, `@capacitor/cli` in the root pulled in a vulnerable `tar` and failed
CI's `npm audit`. (Capacitor 9's CLI is on `tar@^8.0.2`; `npm audit` in this
folder reports 0 vulnerabilities today, but the separation stays.) The root
`tsconfig.json` excludes `mobile/`.

## Layout

| Path | Role |
|------|------|
| `capacitor.config.ts` | Shell config: `server.url` = live site (default `https://appmap.appahouse.com`, override with `CAP_SERVER_URL`). |
| `www/index.html` | Placeholder `webDir`, required by `cap sync`. |
| `ios-widget/Shared/` | Model, API client, Keychain/App Group store, deep links. **Both targets.** |
| `ios-widget/Widget/` | WidgetKit timeline provider and small/medium views. **Widget target only.** |
| `ios-widget/App/` | `App.swift` (replaces the Capacitor template's), native widget setup screen. **App target only.** |
| `ios-widget/config/` | Entitlements for both targets, Info.plist snippets. |

`ios/` (the Xcode project) is generated on the Mac by `npx cap add ios` and is
not committed in this spike. Commit it once the build works, because the widget
target is added to it by hand.

## Identifiers

| Thing | Value |
|-------|-------|
| App bundle id | `com.appahouse.appmap` |
| Widget bundle id | `com.appahouse.appmap.widget` |
| App Group | `group.com.appahouse.appmap` |
| URL scheme | `appmap://` (`appmap://open?path=/`, `appmap://widget-setup`) |
| Widget kind | `AppMapHealthWidget` |

## Prerequisites (Mac)

- Xcode 16 or newer (iOS 17+ SDK), command line tools.
- **Node 24+.** The Capacitor 9 CLI refuses older Node.
- An Apple ID added to Xcode. See "Signing" below for what a free account can't do.
- The App Map server must be on a version that has `GET /api/v1/health/summary`
  (this branch). Until it is deployed, the widget gets a 404 and the setup
  screen says so.

## Build steps

```bash
cd mobile
npm ci

# 1. Generate the Xcode project (Capacitor 9 uses Swift Package Manager; no CocoaPods).
npx cap add ios
# Optional: point at another server first, e.g. a LAN dev box.
#   CAP_SERVER_URL=http://192.168.1.50:4175 npx cap sync ios

# 2. Replace the template App.swift with ours (adds deep links + setup sheet).
cp ios-widget/App/App.swift              ios/App/App/App.swift
cp ios-widget/App/WidgetSetupView.swift  ios/App/App/
mkdir -p ios/App/Shared ios/App/AppMapWidget
cp ios-widget/Shared/*.swift             ios/App/Shared/
cp ios-widget/config/App.entitlements    ios/App/App/

npx cap sync ios
npx cap open ios
```

Then in Xcode (one time):

1. **App target → General**: Minimum Deployments **iOS 17.0** (the template
   says 16.0; `App.swift` uses the iOS 17 `onChange`). Bundle Identifier
   `com.appahouse.appmap`.
2. **App target → Build Settings → Code Signing Entitlements**:
   `App/App.entitlements`. Or add **App Groups** under Signing & Capabilities and
   tick `group.com.appahouse.appmap`, which writes the same file.
3. **App target → Info**: add the URL type from
   `ios-widget/config/App-Info.plist.snippet.xml` (URL Schemes: `appmap`).
4. **Add the shared files to the App target**: drag `ios/App/Shared/` into the
   project navigator, "Create groups", tick the **App** target.
5. **File → New → Target… → Widget Extension.**
   - Product Name `AppMapWidget`, bundle id becomes `com.appahouse.appmap.widget`.
   - **Untick** "Include Live Activity", "Include Control" and "Include
     Configuration App Intent" (this spike uses `StaticConfiguration`).
   - When asked, **Activate** the new scheme.
   - Minimum Deployments: iOS 17.0.
6. Delete the template's generated Swift files in the `AppMapWidget` group
   (keep its `Info.plist` and `Assets.xcassets`). Add
   `ios-widget/Widget/AppMapWidgetBundle.swift` and
   `ios-widget/Widget/AppMapHealthWidget.swift` to the **AppMapWidgetExtension**
   target only.
7. Select the files in `Shared/` and, in the File inspector, tick
   **AppMapWidgetExtension** too (they must be in both targets).
8. **Widget target → Signing & Capabilities → + App Groups** →
   `group.com.appahouse.appmap` (same as `config/AppMapWidgetExtension.entitlements`).
9. Check the widget's `Info.plist` has the `NSExtension` block from
   `config/Widget-Info.plist.snippet.xml` (the template adds it).
10. Pick the **App** scheme and run on a simulator or device.

## Try it

1. App launches → App Map loads from the server → sign in as usual.
2. In the web UI, **API Keys** → create a key named e.g. "iPhone widget" with
   **only `read:health`**. Copy it.
3. Long-press the Home Screen → **+** → App Map → add the small or medium widget.
   It says "Set up widget". Tap it: the app opens the native setup sheet.
   (Or open `appmap://widget-setup` in Safari.)
4. Server URL is prefilled from `server.url`. Paste the key → **Test and save**.
   The sheet shows "Saved: N up, M down" and the widget reloads.
5. Tap the widget → dashboard. On medium, tap a down app's row →
   `/?app=<id>` (the web app ignores `app` today; see open questions).
6. Stop the server or turn on Airplane Mode → after the next refresh the
   widget keeps the last numbers with an orange "wifi.slash" age label.
7. Disable the key in the web UI → widget shows "Key rejected" → tap → setup.

Debug widget refreshes: Xcode → Debug → Attach to Process → `AppMapWidgetExtension`,
or run the **AppMapWidgetExtension** scheme, which hosts it in the simulator.
WidgetKit throttles reloads less while a debugger is attached.

## Signing: free Apple ID vs paid ($99/yr)

The widget needs the **App Groups** capability on both targets, to share the
Keychain item and the cache. Personal (free) teams have historically not been
allowed to add App Groups ("Personal development teams do not support the App
Groups capability"). **Check this on the first build.** If it is refused:

- Simulator: still works for UI and data-path testing.
- Device without paid account: the fallback is an AppIntent-configured widget
  (server URL + key entered in the widget's own "Edit Widget" screen, stored by
  the system with the widget config, no App Group). Weaker key storage, but no
  shared container. Not written in this spike; see the doc.
- Paid account: App Groups + TestFlight. Recommended for real use.

App Store review guideline 4.2 ("minimum functionality", which web-view
wrappers often fail) only matters for public App Store release. For personal
use and TestFlight it is irrelevant.
