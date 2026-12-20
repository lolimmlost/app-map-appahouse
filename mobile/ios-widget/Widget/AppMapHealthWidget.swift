// Home Screen widget: service health at a glance.
// Target membership: AppMapWidgetExtension only.
//
// Data path: the timeline provider calls GET /api/v1/health/summary itself
// with the read:health key from the shared Keychain. The app never has to be
// running. The last good result is cached so failures show stale data, marked.

import SwiftUI
import WidgetKit

// MARK: - Timeline

struct HealthEntry: TimelineEntry {
    enum Problem: Equatable {
        case notConfigured
        case unauthorized
        case unreachable
    }

    let date: Date
    /// Latest summary we have: fresh, or from the cache when `problem` is set.
    let summary: HealthSummary?
    /// When `summary` was fetched from the server.
    let fetchedAt: Date?
    let problem: Problem?

    var isStale: Bool { problem != nil && summary != nil }
}

struct HealthProvider: TimelineProvider {
    func placeholder(in context: Context) -> HealthEntry {
        HealthEntry(date: .now, summary: .preview, fetchedAt: .now, problem: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (HealthEntry) -> Void) {
        if context.isPreview {
            completion(placeholder(in: context))
            return
        }
        Task { completion(await loadEntry()) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HealthEntry>) -> Void) {
        Task {
            let entry = await loadEntry()
            completion(Timeline(entries: [entry], policy: .after(Self.nextRefresh(for: entry))))
        }
    }

    /// Ask sooner while something is down or failing. WidgetKit treats this as
    /// a hint and rations reloads (roughly 40-70 a day), so 15 min is a floor.
    static func nextRefresh(for entry: HealthEntry, now: Date = .now) -> Date {
        let minutes: Double
        if entry.problem == .notConfigured {
            minutes = 60
        } else if entry.problem != nil || (entry.summary?.down ?? 0) > 0 {
            minutes = 15
        } else {
            minutes = 30
        }
        return now.addingTimeInterval(minutes * 60)
    }

    private func loadEntry() async -> HealthEntry {
        guard let api = SettingsStore.api() else {
            return HealthEntry(date: .now, summary: nil, fetchedAt: nil, problem: .notConfigured)
        }
        do {
            let summary = try await api.fetchSummary()
            SnapshotCache.save(summary)
            return HealthEntry(date: .now, summary: summary, fetchedAt: .now, problem: nil)
        } catch let error as AppMapAPIError {
            let cached = SnapshotCache.load()
            let problem: HealthEntry.Problem
            if case .unauthorized = error { problem = .unauthorized } else { problem = .unreachable }
            return HealthEntry(date: .now, summary: cached?.summary, fetchedAt: cached?.fetchedAt, problem: problem)
        } catch {
            let cached = SnapshotCache.load()
            return HealthEntry(date: .now, summary: cached?.summary, fetchedAt: cached?.fetchedAt, problem: .unreachable)
        }
    }
}

// MARK: - Widget

struct AppMapHealthWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: AppMapShared.widgetKind, provider: HealthProvider()) { entry in
            HealthWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("App Map Health")
        .description("How many of your services are up, and which are down.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: - Views

struct HealthWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: HealthEntry

    var body: some View {
        Group {
            if let summary = entry.summary {
                switch family {
                case .systemMedium: MediumHealthView(entry: entry, summary: summary)
                default: SmallHealthView(entry: entry, summary: summary)
                }
            } else {
                SetupPromptView(problem: entry.problem)
            }
        }
        .widgetURL(tapURL)
    }

    /// Whole-widget tap. A bad or missing key goes to setup; otherwise the dashboard.
    private var tapURL: URL {
        switch entry.problem {
        case .notConfigured, .unauthorized: DeepLink.widgetSetup.url
        default: DeepLink.open(path: "/").url
        }
    }
}

private struct SmallHealthView: View {
    let entry: HealthEntry
    let summary: HealthSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HeaderRow(down: summary.down)
            Spacer(minLength: 0)
            Text("\(summary.up)")
                .font(.system(size: 40, weight: .bold, design: .rounded))
                .minimumScaleFactor(0.6)
                .contentTransition(.numericText())
            Text("up of \(summary.monitored)")
                .font(.caption)
                .foregroundStyle(.secondary)
            if summary.down > 0 {
                Text("\(summary.down) down")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.red)
            }
            Spacer(minLength: 0)
            FreshnessLabel(entry: entry, summary: summary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct MediumHealthView: View {
    let entry: HealthEntry
    let summary: HealthSummary

    private let maxRows = 4

    var body: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                HeaderRow(down: summary.down)
                Spacer(minLength: 0)
                Text("\(summary.up) up")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(.green)
                Text("\(summary.down) down")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(summary.down > 0 ? .red : .secondary)
                if summary.unknown > 0 {
                    Text("\(summary.unknown) unknown")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
                FreshnessLabel(entry: entry, summary: summary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(alignment: .leading, spacing: 6) {
                if summary.downApps.isEmpty {
                    Spacer()
                    Label("All good", systemImage: "checkmark.circle.fill")
                        .font(.headline)
                        .foregroundStyle(.green)
                    Spacer()
                } else {
                    ForEach(summary.downApps.prefix(maxRows)) { app in
                        // Per-row tap target (medium and larger only).
                        Link(destination: DeepLink.open(path: "/?app=\(app.id)").url) {
                            HStack(spacing: 6) {
                                Circle().fill(.red).frame(width: 7, height: 7)
                                Text(app.name)
                                    .font(.subheadline)
                                    .lineLimit(1)
                            }
                        }
                    }
                    let hidden = summary.down - min(summary.downApps.count, maxRows)
                    if hidden > 0 {
                        Text("+\(hidden) more")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct HeaderRow: View {
    let down: Int

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: down > 0 ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundStyle(down > 0 ? .red : .green)
            Text("App Map")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
        }
    }
}

/// "Checked 5 min ago", or a stale warning when the last fetch failed.
private struct FreshnessLabel: View {
    let entry: HealthEntry
    let summary: HealthSummary

    var body: some View {
        let checked = summary.lastChecked ?? entry.fetchedAt ?? summary.generatedAt
        HStack(spacing: 3) {
            if entry.isStale {
                Image(systemName: entry.problem == .unauthorized ? "key.slash" : "wifi.slash")
            }
            // Relative text keeps counting up between reloads without a new entry.
            Text(checked, style: .relative)
            Text("ago")
        }
        .font(.caption2)
        .foregroundStyle(entry.isStale ? .orange : .secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}

private struct SetupPromptView: View {
    let problem: HealthEntry.Problem?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: problem == .unreachable ? "wifi.slash" : "key.fill")
                .font(.title2)
                .foregroundStyle(.secondary)
            Text(title)
                .font(.headline)
            Text(subtitle)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var title: String {
        switch problem {
        case .unauthorized: "Key rejected"
        case .unreachable: "Can't reach App Map"
        default: "Set up widget"
        }
    }

    private var subtitle: String {
        switch problem {
        case .unreachable: "Will retry soon."
        default: "Tap to add a read-only API key."
        }
    }
}

// MARK: - Previews

extension HealthSummary {
    static let preview = HealthSummary(
        monitored: 76, up: 74, down: 2, unknown: 0,
        downApps: [
            .init(id: "1", name: "Sonarr", lastChecked: .now.addingTimeInterval(-240), error: "ECONNREFUSED"),
            .init(id: "2", name: "Uptime Kuma", lastChecked: .now.addingTimeInterval(-240), error: "timeout"),
        ],
        downAppsTruncated: false,
        lastChecked: .now.addingTimeInterval(-240),
        generatedAt: .now
    )
}

#Preview("Small", as: .systemSmall) {
    AppMapHealthWidget()
} timeline: {
    HealthEntry(date: .now, summary: .preview, fetchedAt: .now, problem: nil)
    HealthEntry(date: .now, summary: .preview, fetchedAt: .now.addingTimeInterval(-3600), problem: .unreachable)
    HealthEntry(date: .now, summary: nil, fetchedAt: nil, problem: .notConfigured)
}

#Preview("Medium", as: .systemMedium) {
    AppMapHealthWidget()
} timeline: {
    HealthEntry(date: .now, summary: .preview, fetchedAt: .now, problem: nil)
}
