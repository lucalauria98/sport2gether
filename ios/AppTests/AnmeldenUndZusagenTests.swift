import Foundation
import Testing
@testable import App

/// Scheibe 2: Anmeldung per Code und Zusagen.
@MainActor
@Suite(.serialized)
struct AnmeldenUndZusagenTests {
    let stub = StubServer()

    static let eventJSON = #"""
    {"id":"e1","title":"Kick","custom_title":null,"activity":"Fußball","activity_label":"Fußball",
     "starts_at":"2026-09-12T16:30:00Z","duration_min":90,"description":null,
     "place":{"id":"p1","name":"Bolz","lat":51.1,"lon":7.0},"creator":{"name":"Mira"},
     "going":2,"max_participants":2,"min_participants":null,"waiting":2,
     "status":"active","cancel_reason":null,"ended":false,"signed_in":true,
     "series":{"id":"s1","interval_weeks":2,"status":"paused","label":"Jeden zweiten Dienstag um 18:00"},
     "my_status":"waiting","can_edit":false,
     "participants":[{"id":"u1","name":"Mira","status":"in","message":null},
                     {"id":"u2","name":"Ben","status":"in","message":"Komme später"},
                     {"id":"u3","name":"Cem","status":"waiting","message":null},
                     {"id":"u4","name":"Dana","status":"waiting","message":null}]}
    """#

    @Test func terminMitTeilnehmendenWirdGelesen() throws {
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(Self.eventJSON.utf8))
        #expect(event.isFull)
        #expect(event.isWaiting)
        #expect(event.isOpen)
        #expect(event.creator.name == "Mira")
        #expect(event.participants[1].message == "Komme später")
        #expect(event.waitingPosition(of: "u4") == 2)
        #expect(event.waitingPosition(of: "u1") == nil)
        #expect(event.waitingPosition(of: nil) == nil)
        #expect(event.series?.isPaused == true)
        #expect(event.series?.label == "Jeden zweiten Dienstag um 18:00")
    }

    @Test func fehlerMitFeld() {
        let data = Data(#"{"error":"Der Zeitpunkt liegt in der Vergangenheit.","field":"starts_at"}"#.utf8)
        #expect(throws: APIError.server(status: 400, message: "Der Zeitpunkt liegt in der Vergangenheit.", field: "starts_at")) {
            try APIClient.check(status: 400, data: data)
        }
        #expect(APIError.server(status: 400, message: "x", field: "starts_at").field == "starts_at")
    }

    @Test func anmeldenSpeichertToken() async throws {
        let api = stub.client()
        stub.respond("POST /api/v1/auth/code", 200, #"{"ok":true,"dev_code":"123456"}"#)
        stub.respond("POST /api/v1/auth/token", 200, #"""
        {"token":"tok","user":{"id":"u1","email":"a@b.de","display_name":"a"},"needs_name":true}
        """#)
        let session = Session(client: api)
        #expect(!session.isSignedIn)

        let devCode = try await session.requestCode(email: "a@b.de")
        #expect(devCode == "123456")
        let needsName = try await session.verify(email: "a@b.de", code: "123456")
        #expect(needsName)
        #expect(session.isSignedIn)
        #expect(session.me?.displayName == "a")
        #expect(api.tokens.token == "tok")

        let sent = try #require(StubServer.body(of: stub.seen.last))
        let body = try JSONDecoder().decode([String: String].self, from: sent)
        #expect(body == ["email": "a@b.de", "code": "123456"])
    }

    @Test func falscherCodeZeigtTextVomServer() async {
        let api = stub.client()
        stub.respond("POST /api/v1/auth/token", 400, #"{"error":"Der Code stimmt nicht.","field":"code"}"#)
        let session = Session(client: api)
        await #expect(throws: APIError.server(status: 400, message: "Der Code stimmt nicht.", field: "code")) {
            _ = try await session.verify(email: "a@b.de", code: "000000")
        }
        #expect(!session.isSignedIn)
    }

    @Test func abgelaufenerTokenMeldetAb() async {
        let api = stub.client(token: "alt")
        stub.respond("GET /api/v1/me", 401, #"{"error":"Bitte melde dich an."}"#)
        let session = Session(client: api)
        #expect(session.isSignedIn)
        await session.refresh()
        #expect(!session.isSignedIn)
        #expect(api.tokens.token == nil)
    }

    @Test func ohneVerbindungBleibtManAngemeldet() async {
        let api = stub.client(token: "tok")
        stub.respond("GET /api/v1/me", 500, #"{"error":"kaputt"}"#)
        let session = Session(client: api)
        await session.refresh()
        #expect(session.isSignedIn)
    }

    @Test func zusagenSchicktTokenUndUebernimmtAntwort() async throws {
        let api = stub.client(token: "tok")
        stub.respond("POST /api/v1/events/e1/join", 200, Self.eventJSON)
        let model = EventModel(id: "e1", client: api)
        let ok = await model.join()
        #expect(ok)
        #expect(model.event?.isWaiting == true)
        #expect(stub.seen.last?.value(forHTTPHeaderField: "Authorization") == "Bearer tok")
    }

    @Test func zusageFehlerBleibtAufDerSeite() async {
        let api = stub.client(token: "tok")
        stub.respond("POST /api/v1/events/e1/join", 400, #"{"error":"Dieser Termin ist schon vorbei."}"#)
        let model = EventModel(id: "e1", client: api)
        let ok = await model.join()
        #expect(!ok)
        #expect(model.actionError == "Dieser Termin ist schon vorbei.")
    }
}
