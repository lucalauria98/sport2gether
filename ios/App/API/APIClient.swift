import Foundation

/// Fehler beim Gespraech mit dem Server. Der Text ist fuer Menschen gedacht
/// und kommt, wenn moeglich, direkt vom Server ({ "error": "..." }).
enum APIError: LocalizedError, Equatable {
    /// field: das Eingabefeld, zu dem der Fehler gehoert, etwa "starts_at"
    case server(status: Int, message: String, field: String? = nil)
    /// 409 beim Anlegen: zur gleichen Zeit ist am Ort schon etwas los
    case conflict(message: String, events: [EventSummary])
    case unauthorized
    case offline
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .server(_, let message, _): message
        case .conflict(let message, _): message
        case .unauthorized: "Bitte melde dich erneut an."
        case .offline: "Keine Verbindung zum Server."
        case .invalidResponse: "Der Server hat unerwartet geantwortet."
        }
    }

    var field: String? {
        if case .server(_, _, let field) = self { return field }
        return nil
    }
}

extension Notification.Name {
    /// Der Server kennt den Token nicht mehr. Session meldet sich dann ab.
    static let apiUnauthorized = Notification.Name("apiUnauthorized")
}

/// Antwort { "ok": true }
struct OKResponse: Decodable, Sendable {
    let ok: Bool
}

/// Spricht mit /api/v1 auf dem Server. Haengt den Token aus dem Schluesselbund
/// an, wenn einer da ist. Vertrag mit dem Server: docs/api.md.
struct APIClient: Sendable {
    static let shared = APIClient(baseURL: AppConfig.apiBaseURL, tokens: KeychainTokenStore())

    let baseURL: URL
    let tokens: any TokenStore
    var session: URLSession = .shared

    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }()

    static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        return e
    }()

    func get<T: Decodable>(_ path: String) async throws -> T {
        try await send(request(path, method: "GET"))
    }

    func post<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try await send(request(path, method: "POST", body: body))
    }

    /// POST ohne Eingabe
    func post<T: Decodable>(_ path: String) async throws -> T {
        try await send(request(path, method: "POST", body: [String: String]()))
    }

    func patch<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try await send(request(path, method: "PATCH", body: body))
    }

    func put<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try await send(request(path, method: "PUT", body: body))
    }

    func delete<T: Decodable>(_ path: String) async throws -> T {
        try await send(request(path, method: "DELETE"))
    }

    func request(_ path: String, method: String) -> URLRequest {
        var req = URLRequest(url: url(for: path))
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token = tokens.token {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return req
    }

    func request(_ path: String, method: String, body: some Encodable) throws -> URLRequest {
        var req = request(path, method: method)
        req.httpBody = try Self.encoder.encode(body)
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return req
    }

    /// Haengt den Pfad an die Basisadresse. Ein Teil nach "?" ist die Abfrage
    /// und darf nicht als Pfad maskiert werden (sonst wird "?" zu "%3F").
    func url(for path: String) -> URL {
        let parts = path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let url = baseURL.appending(path: String(parts[0]))
        guard parts.count == 2,
              var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return url }
        components.percentEncodedQuery = String(parts[1])
        return components.url ?? url
    }

    private func send<T: Decodable>(_ req: URLRequest) async throws -> T {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw APIError.offline
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse }
        do {
            try Self.check(status: http.statusCode, data: data)
        } catch APIError.unauthorized {
            // Nur wenn wir einen Token geschickt haben, ist er abgelaufen.
            if req.value(forHTTPHeaderField: "Authorization") != nil {
                tokens.clear()
                NotificationCenter.default.post(
                    name: .apiUnauthorized, object: nil, userInfo: ["base": baseURL.absoluteString])
            }
            throw APIError.unauthorized
        }
        do {
            return try Self.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.invalidResponse
        }
    }

    /// Wirft bei einem Fehlerstatus, mit dem Text des Servers, wenn es einen gibt.
    static func check(status: Int, data: Data) throws {
        guard !(200..<300).contains(status) else { return }
        if status == 401 { throw APIError.unauthorized }
        struct ServerError: Decodable {
            let error: String
            let field: String?
            let conflicts: [EventSummary]?
        }
        let parsed = try? decoder.decode(ServerError.self, from: data)
        if status == 409, let parsed, let conflicts = parsed.conflicts {
            throw APIError.conflict(message: parsed.error, events: conflicts)
        }
        throw APIError.server(status: status, message: parsed?.error ?? "Fehler \(status)", field: parsed?.field)
    }
}
