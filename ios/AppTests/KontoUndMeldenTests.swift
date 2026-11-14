import Foundation
import Testing
@testable import App

/// Scheibe 4: Konto, Meine Termine, Melden.
@MainActor
@Suite(.serialized)
struct KontoUndMeldenTests {
    @Test func meldungMitGrundUndText() throws {
        #expect(ReportBody.reason("Spam oder Werbung", details: "  ") == "Spam oder Werbung")
        #expect(ReportBody.reason("Etwas anderes", details: "Falscher Ort") == "Etwas anderes: Falscher Ort")
        let body = ReportBody(targetType: "event", targetID: "e1", reason: "x")
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(body)) as! [String: String]
        #expect(json == ["target_type": "event", "target_id": "e1", "reason": "x"])
        #expect(ReportTarget.user(id: "u1", name: "Ben").type == "user")
    }

    @Test func meineTermineMitMarken() throws {
        let json = Data(#"""
        {"events":[
         {"id":"a","title":"Kick","activity":"Fußball","activity_label":"Fußball","starts_at":"2026-11-13T17:00:00Z",
          "going":3,"max_participants":null,"status":"active","place":{"id":"p","name":"Bolz"},"my_status":"in","is_mine":true},
         {"id":"b","title":"Yoga","activity":"Yoga","activity_label":"Yoga","starts_at":"2026-11-14T07:00:00Z",
          "going":5,"max_participants":5,"status":"active","place":{"id":"p","name":"Wiese"},"my_status":"waiting","is_mine":false},
         {"id":"c","title":"Lauf","activity":"Laufen","activity_label":"Laufen","starts_at":"2026-11-15T07:00:00Z",
          "going":0,"max_participants":null,"status":"cancelled","place":{"id":"p","name":"Wald"},"my_status":"in","is_mine":false}
        ]}
        """#.utf8)
        let list = try APIClient.decoder.decode(EventList.self, from: json)
        #expect(EventBadge.badges(for: list.events[0]) == [.mine])
        #expect(EventBadge.badges(for: list.events[1]) == [.waiting])
        #expect(EventBadge.badges(for: list.events[2]) == [.cancelled])
    }

    @Test func kontoLoeschenMeldetAb() async throws {
        let stub = StubServer()
        stub.respond("DELETE /api/v1/me", 200, #"{"ok":true}"#)
        let tokens = MemoryTokenStore("tok")
        let api = APIClient(baseURL: stub.base, tokens: tokens, session: StubProtocol.session)
        let session = Session(client: api)
        try await session.deleteAccount()
        #expect(!session.isSignedIn)
        #expect(tokens.token == nil)
        #expect(stub.seen.last?.httpMethod == "DELETE")
    }

    @Test func loeschenScheitertKontoBleibt() async {
        let stub = StubServer()
        stub.respond("DELETE /api/v1/me", 500, #"{"error":"Das Löschen hat nicht geklappt."}"#)
        let api = APIClient(baseURL: stub.base, tokens: MemoryTokenStore("tok"), session: StubProtocol.session)
        let session = Session(client: api)
        await #expect(throws: APIError.self) { try await session.deleteAccount() }
        #expect(session.isSignedIn)
    }

    @Test func abmeldenSchicktTokenUndVergisstIhn() async {
        let stub = StubServer()
        stub.respond("POST /api/v1/auth/logout", 200, #"{"ok":true}"#)
        let tokens = MemoryTokenStore("tok")
        let api = APIClient(baseURL: stub.base, tokens: tokens, session: StubProtocol.session)
        let session = Session(client: api)
        await session.signOut()
        #expect(stub.seen.last?.value(forHTTPHeaderField: "Authorization") == "Bearer tok")
        #expect(tokens.token == nil)
        #expect(!session.isSignedIn)
    }
}
