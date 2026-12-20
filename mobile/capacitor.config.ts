import type { CapacitorConfig } from "@capacitor/cli"

// The CLI evaluates this file in Node; declared here so no @types/node is needed.
declare const process: { env: Record<string, string | undefined> }

/**
 * Capacitor config for the App Map iOS shell (SPIKE).
 *
 * Thin shell: a WKWebView pointed at the live App Map server (`server.url`).
 * Nothing is bundled; SSR, Better Auth cookies and the API all keep running on
 * the server. Native code is added only where the web can't reach: the Home
 * Screen widget (WidgetKit extension, see ios-widget/) and the small native
 * screen that stores the widget's API key.
 *
 * This package is separate from the web app's package.json on purpose: the
 * Capacitor CLI is build tooling for the Mac only and must never land in the
 * root lockfile (that is what broke `npm audit` in the aidj spike).
 *
 * The default host is a guess taken from src/lib/auth.server.ts; confirm it.
 * Point at another environment with CAP_SERVER_URL, e.g. a LAN dev server:
 *   CAP_SERVER_URL=http://192.168.1.50:4175 npx cap sync ios
 */
const serverUrl = process.env.CAP_SERVER_URL ?? "https://appmap.appahouse.com"
const serverHost = new URL(serverUrl).host

const config: CapacitorConfig = {
    appId: "com.appahouse.appmap",
    appName: "App Map",
    // Required by the CLI even in server.url mode. A placeholder page.
    webDir: "www",
    server: {
        url: serverUrl,
        cleartext: serverUrl.startsWith("http://"),
        // Keep auth (incl. SSO redirects) inside the WebView. Add your
        // identity provider's host here if sign-in bounces out to Safari.
        allowNavigation: [serverHost]
    },
    ios: {
        contentInset: "always"
    }
}

export default config
