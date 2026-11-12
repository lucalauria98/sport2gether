import Foundation
import Testing
@testable import App

/// Token-Ablage im Arbeitsspeicher, damit Tests den Schluesselbund nicht anfassen.
final class MemoryTokenStore: TokenStore, @unchecked Sendable {
    var token: String?
    init(_ token: String? = nil) { self.token = token }
    func save(_ token: String) { self.token = token }
    func clear() { token = nil }
}

struct APIClientTests {
    let base = URL(string: "http://localhost:3000")!

    @Test func requestHaengtPfadUndTokenAn() {
        let client = APIClient(baseURL: base, tokens: MemoryTokenStore("abc"))
        let req = client.request("/api/v1/me", method: "GET")
        #expect(req.url?.absoluteString == "http://localhost:3000/api/v1/me")
        #expect(req.value(forHTTPHeaderField: "Authorization") == "Bearer abc")
    }

    @Test func abfrageWirdNichtAlsPfadMaskiert() {
        let client = APIClient(baseURL: base, tokens: MemoryTokenStore())
        let req = client.request("/api/v1/places?bbox=6.9,51.1,7.2,51.2", method: "GET")
        #expect(req.url?.absoluteString == "http://localhost:3000/api/v1/places?bbox=6.9,51.1,7.2,51.2")
    }

    @Test func ohneTokenKeinAuthorizationHeader() {
        let client = APIClient(baseURL: base, tokens: MemoryTokenStore())
        let req = client.request("/api/health", method: "GET")
        #expect(req.value(forHTTPHeaderField: "Authorization") == nil)
    }

    @Test func fehlertextKommtVomServer() {
        let data = Data(#"{"error":"Bitte warte ein paar Minuten."}"#.utf8)
        #expect(throws: APIError.server(status: 429, message: "Bitte warte ein paar Minuten.")) {
            try APIClient.check(status: 429, data: data)
        }
    }

    @Test func status401HeisstNeuAnmelden() {
        #expect(throws: APIError.unauthorized) {
            try APIClient.check(status: 401, data: Data())
        }
    }

    @Test func erfolgWirftNicht() throws {
        try APIClient.check(status: 200, data: Data())
    }
}
