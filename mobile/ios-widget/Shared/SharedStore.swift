// Settings and cache shared by the app and the widget through the App Group.
// Target membership: App AND AppMapWidgetExtension.
//
// - API key: Keychain, using the App Group as the keychain access group, so both
//   targets can read it. Accessible after first unlock, because the widget
//   refreshes while the phone is locked.
// - Server URL + last good summary: App Group UserDefaults (not secret).

import Foundation
import Security

enum AppMapShared {
    static let appGroupID = "group.com.appahouse.appmap"
    static let widgetKind = "AppMapHealthWidget"
    static let urlScheme = "appmap"

    static var defaults: UserDefaults {
        // nil only when the App Groups entitlement is missing: a build setup error.
        UserDefaults(suiteName: appGroupID) ?? .standard
    }
}

enum SettingsStore {
    private static let serverURLKey = "serverURL"
    private static let keychainService = "com.appahouse.appmap.api-key"
    private static let keychainAccount = "widget"

    static var serverURL: URL? {
        get { AppMapShared.defaults.string(forKey: serverURLKey).flatMap(URL.init(string:)) }
        set { AppMapShared.defaults.set(newValue?.absoluteString, forKey: serverURLKey) }
    }

    static var isConfigured: Bool { serverURL != nil && apiKey() != nil }

    static func api() -> AppMapAPI? {
        guard let serverURL, let key = apiKey() else { return nil }
        return AppMapAPI(baseURL: serverURL, apiKey: key)
    }

    // MARK: Keychain

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecAttrAccessGroup as String: AppMapShared.appGroupID,
        ]
    }

    static func apiKey() -> String? {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data
        else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    static func setAPIKey(_ key: String) -> Bool {
        deleteAPIKey()
        var query = baseQuery
        query[kSecValueData as String] = Data(key.utf8)
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(query as CFDictionary, nil) == errSecSuccess
    }

    static func deleteAPIKey() {
        SecItemDelete(baseQuery as CFDictionary)
    }
}

/// Last good summary, so the widget can show stale data (clearly marked) when
/// the server can't be reached instead of going blank.
struct CachedSnapshot: Codable {
    let summary: HealthSummary
    let fetchedAt: Date
}

enum SnapshotCache {
    private static let key = "lastSummary"

    static func load() -> CachedSnapshot? {
        guard let data = AppMapShared.defaults.data(forKey: key) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(CachedSnapshot.self, from: data)
    }

    static func save(_ summary: HealthSummary, fetchedAt: Date = .now) {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if let data = try? encoder.encode(CachedSnapshot(summary: summary, fetchedAt: fetchedAt)) {
            AppMapShared.defaults.set(data, forKey: key)
        }
    }

    static func clear() {
        AppMapShared.defaults.removeObject(forKey: key)
    }
}

/// URLs the widget opens. Parsed by the app in App.swift.
enum DeepLink: Equatable {
    /// Load this path of the App Map site in the shell's WebView.
    case open(path: String)
    /// Show the native widget setup screen (server URL + API key).
    case widgetSetup

    var url: URL {
        var components = URLComponents()
        components.scheme = AppMapShared.urlScheme
        switch self {
        case .open(let path):
            components.host = "open"
            components.queryItems = [URLQueryItem(name: "path", value: path)]
        case .widgetSetup:
            components.host = "widget-setup"
        }
        return components.url!
    }

    init?(url: URL) {
        guard url.scheme == AppMapShared.urlScheme else { return nil }
        switch url.host() {
        case "open":
            let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "path" })?.value ?? "/"
            // Only same-site paths: never let a link point the WebView elsewhere.
            self = .open(path: path.hasPrefix("/") && !path.hasPrefix("//") ? path : "/")
        case "widget-setup":
            self = .widgetSetup
        default:
            return nil
        }
    }
}
