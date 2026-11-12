import Foundation

/// Fehler beim Gespraech mit dem Server. Der Text ist fuer Menschen gedacht
/// und kommt, wenn moeglich, direkt vom Server ({ "error": "..." }).
enum APIError: LocalizedError, Equatable {
    case server(status: Int, message: String)
    case unauthorized
    case offline
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .server(_, let message): message
        case .unauthorized: "Bitte melde dich erneut an."
        case .offline: "Keine Verbindung zum Server."
        case .invalidResponse: "Der Server hat unerwartet geantwortet."
        }
    }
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
        var req = request(path, method: "POST")
        req.httpBody = try Self.encoder.encode(body)
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return try await send(req)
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
        try Self.check(status: http.statusCode, data: data)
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
        struct ServerError: Decodable { let error: String }
        let message = (try? decoder.decode(ServerError.self, from: data))?.error
        throw APIError.server(status: status, message: message ?? "Fehler \(status)")
    }
}
