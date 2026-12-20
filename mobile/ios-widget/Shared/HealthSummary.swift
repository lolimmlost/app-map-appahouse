// Shared model + API client for the App Map widget.
// Target membership: App AND AppMapWidgetExtension.
//
// Mirrors GET /api/v1/health/summary (src/lib/server/health-summary.server.ts).

import Foundation

struct HealthSummary: Codable, Equatable {
    struct DownApp: Codable, Equatable, Identifiable {
        let id: String
        let name: String
        let lastChecked: Date?
        let error: String?
    }

    /// Apps with health checks enabled.
    let monitored: Int
    let up: Int
    let down: Int
    let unknown: Int
    /// Down apps sorted by name, capped by the `limit` query param.
    let downApps: [DownApp]
    let downAppsTruncated: Bool
    /// Most recent check across monitored apps (server side).
    let lastChecked: Date?
    /// When the server built this summary.
    let generatedAt: Date
}

private struct SummaryEnvelope: Decodable {
    let data: HealthSummary
}

enum AppMapAPIError: Error, Equatable {
    case notConfigured
    /// 401/403: key missing, revoked, expired or lacking read:health.
    case unauthorized(status: Int)
    case rateLimited
    case http(status: Int)
    case invalidResponse
    case unreachable(String)
}

struct AppMapAPI {
    let baseURL: URL
    let apiKey: String

    /// Room for the medium widget's list; the count still covers all down apps.
    static let downListLimit = 6

    func fetchSummary(limit: Int = AppMapAPI.downListLimit) async throws -> HealthSummary {
        var url = baseURL.appending(path: "api/v1/health/summary")
        url.append(queryItems: [URLQueryItem(name: "limit", value: String(limit))])

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        let result: (Data, URLResponse)
        do {
            result = try await URLSession.shared.data(for: request)
        } catch {
            throw AppMapAPIError.unreachable(error.localizedDescription)
        }
        let (data, response) = result

        guard let http = response as? HTTPURLResponse else { throw AppMapAPIError.invalidResponse }
        switch http.statusCode {
        case 200: break
        case 401, 403: throw AppMapAPIError.unauthorized(status: http.statusCode)
        case 429: throw AppMapAPIError.rateLimited
        default: throw AppMapAPIError.http(status: http.statusCode)
        }

        do {
            return try Self.decoder.decode(SummaryEnvelope.self, from: data).data
        } catch {
            throw AppMapAPIError.invalidResponse
        }
    }

    /// The server sends `Date.toISOString()` (with milliseconds); `.iso8601` alone rejects those.
    static let decoder: JSONDecoder = {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let string = try container.decode(String.self)
            if let date = withFraction.date(from: string) ?? plain.date(from: string) {
                return date
            }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Bad date: \(string)")
        }
        return decoder
    }()
}
