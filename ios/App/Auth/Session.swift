import Foundation

/// Das eigene Konto (GET /api/v1/me).
struct Me: Decodable, Equatable, Sendable {
    let id: String
    let email: String
    let displayName: String
    /// Freiwillig, nur fuer Termine mit Zielgruppe (E24): female, male, diverse
    var gender: String? = nil
    var birthYear: Int? = nil

    enum CodingKeys: String, CodingKey {
        case id, email, gender
        case displayName = "display_name"
        case birthYear = "birth_year"
    }
}

/// PATCH /api/v1/me fuer Geschlecht und Geburtsjahr. null leert.
struct PersonFactsBody: Encodable, Sendable {
    let gender: String?
    let birthYear: Int?

    enum CodingKeys: String, CodingKey {
        case gender
        case birthYear = "birth_year"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(gender, forKey: .gender)
        try c.encode(birthYear, forKey: .birthYear)
    }
}

struct CodeResponse: Decodable, Sendable {
    let ok: Bool
    /// Nur in der Entwicklung ohne Mailversand
    let devCode: String?

    enum CodingKeys: String, CodingKey {
        case ok
        case devCode = "dev_code"
    }
}

struct TokenResponse: Decodable, Sendable {
    let token: String
    let user: Me
    let needsName: Bool

    enum CodingKeys: String, CodingKey {
        case token, user
        case needsName = "needs_name"
    }
}

/// Anmeldung und eigenes Konto. Eine Instanz fuer die ganze App, liegt in
/// der Environment. `changes` zaehlt jede Aenderung an Terminen oder am
/// Konto, damit Listen und Karte neu laden.
@MainActor
@Observable
final class Session {
    private(set) var me: Me?
    private(set) var isSignedIn: Bool
    private(set) var changes = 0

    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
        isSignedIn = client.tokens.token != nil
        let base = client.baseURL.absoluteString
        NotificationCenter.default.addObserver(
            forName: .apiUnauthorized, object: nil, queue: .main
        ) { [weak self] note in
            // Nur die Sitzung fuer diesen Server (in Tests gibt es mehrere)
            guard note.userInfo?["base"] as? String == base else { return }
            MainActor.assumeIsolated { self?.signedOutLocally() }
        }
    }

    /// Beim Start: Konto laden. Ohne Verbindung bleibt man angemeldet.
    func refresh() async {
        guard isSignedIn else { return }
        do {
            me = try await client.get("/api/v1/me")
        } catch APIError.unauthorized {
            signedOutLocally()
        } catch {}
    }

    /// Schickt den Code per Mail. Gibt ihn nur in der Entwicklung zurueck.
    func requestCode(email: String) async throws -> String? {
        let response: CodeResponse = try await client.post("/api/v1/auth/code", body: ["email": email])
        return response.devCode
    }

    /// Meldet mit dem Code an. Gibt zurueck, ob nach einem Namen gefragt werden soll.
    func verify(email: String, code: String) async throws -> Bool {
        let response: TokenResponse = try await client.post(
            "/api/v1/auth/token", body: ["email": email, "code": code])
        client.tokens.save(response.token)
        me = response.user
        isSignedIn = true
        changes += 1
        return response.needsName
    }

    func rename(_ name: String) async throws {
        me = try await client.patch("/api/v1/me", body: ["display_name": name])
        changes += 1
    }

    /// Angaben fuer Termine mit Zielgruppe (E24). Andere sehen sie nicht.
    func updateFacts(gender: String?, birthYear: Int?) async throws {
        me = try await client.patch("/api/v1/me", body: PersonFactsBody(gender: gender, birthYear: birthYear))
        changes += 1
    }

    func signOut() async {
        let _: OKResponse? = try? await client.post("/api/v1/auth/logout")
        signedOutLocally()
    }

    func deleteAccount() async throws {
        let _: OKResponse = try await client.delete("/api/v1/me")
        signedOutLocally()
    }

    /// Nach Zusagen, Anlegen, Aendern: Listen und Karte laden neu.
    func didChange() {
        changes += 1
    }

    private func signedOutLocally() {
        client.tokens.clear()
        me = nil
        isSignedIn = false
        changes += 1
    }
}
