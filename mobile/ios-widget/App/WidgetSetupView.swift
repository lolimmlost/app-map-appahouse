// Native screen where the widget's server URL and API key are entered once.
// Opened by appmap://widget-setup (the widget links here when unconfigured or
// when the key is rejected). Target membership: App only.
//
// The key is tested against the summary endpoint before it is saved, so a
// typo or a key without read:health is caught here, not on the Home Screen.

import SwiftUI
import WidgetKit

struct WidgetSetupView: View {
    let defaultServerURL: URL?

    @Environment(\.dismiss) private var dismiss
    @State private var serverURL = ""
    @State private var apiKey = ""
    @State private var hasSavedKey = SettingsStore.apiKey() != nil
    @State private var status: Status = .idle

    enum Status: Equatable {
        case idle
        case testing
        case saved(HealthSummary)
        case failed(String)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://appmap.example.com", text: $serverURL)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("Server")
                }

                Section {
                    SecureField(hasSavedKey ? "Saved. Paste a new key to replace it" : "apmap_…", text: $apiKey)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("API key")
                } footer: {
                    Text("In App Map, open API Keys and create a key with only the read:health scope. It is stored in the iOS Keychain on this device.")
                }

                Section {
                    Button(action: testAndSave) {
                        if status == .testing {
                            ProgressView()
                        } else {
                            Text("Test and save")
                        }
                    }
                    .disabled(status == .testing || serverURL.isEmpty || (apiKey.isEmpty && !hasSavedKey))

                    if hasSavedKey {
                        Button("Remove key", role: .destructive, action: removeKey)
                    }
                }

                switch status {
                case .saved(let summary):
                    Section {
                        Label("Saved: \(summary.up) up, \(summary.down) down", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                    }
                case .failed(let message):
                    Section {
                        Label(message, systemImage: "xmark.octagon.fill")
                            .foregroundStyle(.red)
                    }
                default:
                    EmptyView()
                }
            }
            .navigationTitle("Widget")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .onAppear {
                serverURL = (SettingsStore.serverURL ?? defaultServerURL)?.absoluteString ?? ""
            }
        }
    }

    private func testAndSave() {
        let trimmedURL = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmedURL), url.scheme == "https" || url.scheme == "http", url.host() != nil else {
            status = .failed("Enter a full URL, like https://appmap.example.com")
            return
        }
        let trimmedKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let key = trimmedKey.isEmpty ? SettingsStore.apiKey() : trimmedKey else {
            status = .failed("Paste an API key.")
            return
        }

        status = .testing
        Task {
            do {
                let summary = try await AppMapAPI(baseURL: url, apiKey: key).fetchSummary()
                SettingsStore.serverURL = url
                guard SettingsStore.setAPIKey(key) else {
                    status = .failed("Could not save the key to the Keychain. Check the App Groups entitlement.")
                    return
                }
                SnapshotCache.save(summary)
                WidgetCenter.shared.reloadTimelines(ofKind: AppMapShared.widgetKind)
                apiKey = ""
                hasSavedKey = true
                status = .saved(summary)
            } catch let error as AppMapAPIError {
                status = .failed(Self.message(for: error))
            } catch {
                status = .failed(error.localizedDescription)
            }
        }
    }

    private func removeKey() {
        SettingsStore.deleteAPIKey()
        SnapshotCache.clear()
        WidgetCenter.shared.reloadTimelines(ofKind: AppMapShared.widgetKind)
        hasSavedKey = false
        status = .idle
    }

    private static func message(for error: AppMapAPIError) -> String {
        switch error {
        case .unauthorized(let code) where code == 403:
            "Key refused (403). It may be disabled, expired, or missing read:health."
        case .unauthorized:
            "Key not recognised (401)."
        case .rateLimited:
            "Rate limited. Try again in a minute."
        case .http(let code):
            "Server answered \(code). Is this the App Map URL?"
        case .invalidResponse:
            "Unexpected response. Is the server on a version with /api/v1/health/summary?"
        case .unreachable(let detail):
            "Can't reach the server: \(detail)"
        case .notConfigured:
            "Not configured."
        }
    }
}
