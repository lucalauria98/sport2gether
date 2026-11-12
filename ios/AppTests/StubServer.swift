import Foundation
@testable import App

/// Ein Server ohne Netz fuer einen Test. Jeder hat einen eigenen Host, damit
/// parallel laufende Tests sich nicht in die Quere kommen.
final class StubServer: @unchecked Sendable {
    let host = "stub-\(UUID().uuidString.lowercased()).test"
    var base: URL { URL(string: "http://\(host)")! }

    /// key: "METHODE /pfad", etwa "POST /api/v1/auth/token"
    func respond(_ key: String, _ status: Int, _ body: String) {
        StubProtocol.set("\(host) \(key)", status: status, body: body)
    }

    var seen: [URLRequest] { StubProtocol.requests(for: host) }

    func client(token: String? = nil) -> APIClient {
        APIClient(baseURL: base, tokens: MemoryTokenStore(token), session: StubProtocol.session)
    }

    /// Rumpf einer gesendeten Anfrage (URLProtocol sieht ihn als Stream).
    static func body(of request: URLRequest?) -> Data? {
        guard let request else { return nil }
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while stream.hasBytesAvailable {
            let n = stream.read(&buffer, maxLength: buffer.count)
            if n <= 0 { break }
            data.append(buffer, count: n)
        }
        return data
    }
}

final class StubProtocol: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var responses: [String: (Int, String)] = [:]
    nonisolated(unsafe) private static var seenRequests: [URLRequest] = []

    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubProtocol.self]
        return URLSession(configuration: config)
    }()

    static func set(_ key: String, status: Int, body: String) {
        lock.withLock { responses[key] = (status, body) }
    }

    static func requests(for host: String) -> [URLRequest] {
        lock.withLock { seenRequests.filter { $0.url?.host == host } }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let url = request.url!
        let key = "\(url.host ?? "") \(request.httpMethod ?? "GET") \(url.path)"
        let (status, body) = Self.lock.withLock { () -> (Int, String) in
            Self.seenRequests.append(request)
            return Self.responses[key] ?? (404, #"{"error":"nicht vorbereitet"}"#)
        }
        let response = HTTPURLResponse(
            url: url, statusCode: status, httpVersion: nil,
            headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
