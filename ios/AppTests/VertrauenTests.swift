import Foundation
import Testing
@testable import App

/// Vertrauen nach dem Prinzip Kleinanzeigen (KONZEPT E22): wer war da,
/// Abzeichen, Mitglied seit.
@MainActor
@Suite(.serialized)
struct VertrauenTests {
    let stub = StubServer()

    /// Ein vergangener Termin aus Sicht von Mira, die ihn angelegt hat
    static let ended = AnmeldenUndZusagenTests.eventJSON
        .replacingOccurrences(of: #""ended":false"#, with: #""ended":true,"after":{"can_confirm":true,"confirmed":false}"#)
        .replacingOccurrences(of: #"{"id":"u2","name":"Ben","status":"in","message":"Komme später"}"#,
                              with: #"{"id":"u2","name":"Ben","status":"in","message":"Komme später","attended":null,"can_kudos":true,"my_kudos":["freundlich"]}"#)

    @Test func vergangenerTerminWirdGelesen() throws {
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(Self.ended.utf8))
        #expect(event.after == EventDetail.After(canConfirm: true, confirmed: false))
        let ben = try #require(event.participants.first { $0.id == "u2" })
        #expect(ben.canKudos == true)
        #expect(ben.myKudos == ["freundlich"])
        #expect(ben.attended == nil)
        // Aeltere Antworten ohne die Felder
        let cem = try #require(event.participants.first { $0.id == "u3" })
        #expect(cem.canKudos == nil)
    }

    @Test func werWarDaWirdBestaetigt() async throws {
        stub.respond("POST /api/v1/events/e1/attendance", 200, Self.ended
            .replacingOccurrences(of: #""confirmed":false"#, with: #""confirmed":true"#))
        let model = EventModel(id: "e1", client: stub.client(token: "t"))
        #expect(await model.confirmAttendance(present: ["u2"]))
        #expect(model.event?.after?.confirmed == true)
        let sent = try #require(StubServer.body(of: stub.seen.last))
        #expect(try JSONDecoder().decode([String: [String]].self, from: sent) == ["present": ["u2"]])
    }

    @Test func abzeichenGehenRaus() async throws {
        stub.respond("POST /api/v1/events/e1/kudos", 200, Self.ended)
        let model = EventModel(id: "e1", client: stub.client(token: "t"))
        #expect(await model.setKudos(for: "u2", kinds: [.zuverlaessig, .puenktlich]))
        let sent = try #require(StubServer.body(of: stub.seen.last))
        let json = try JSONSerialization.jsonObject(with: sent) as! [String: Any]
        #expect(json["to"] as? String == "u2")
        #expect(json["kinds"] as? [String] == ["zuverlaessig", "puenktlich"])
    }

    @Test func nichtErlaubtZeigtDenText() async {
        stub.respond("POST /api/v1/events/e1/kudos", 403,
                     #"{"error":"Abzeichen gibt es nur unter Leuten, die zusammen da waren, bis 30 Tage danach."}"#)
        let model = EventModel(id: "e1", client: stub.client(token: "t"))
        #expect(await model.setKudos(for: "u2", kinds: [.freundlich]) == false)
        #expect(model.actionError?.hasPrefix("Abzeichen gibt es nur") == true)
    }

    @Test func personMitVertrauen() throws {
        let json = #"""
        {"id":"u2","name":"Ben","is_me":false,"i_follow":false,"follows_me":false,"friends":false,
         "followers":0,"following":0,"events":[],
         "trust":{"member_since":"2026-10-02T08:00:00Z","meetings":8,"attended":8,"confirmed":9,
                  "kudos":{"zuverlaessig":12,"freundlich":5,"puenktlich":0}}}
        """#
        let person = try APIClient.decoder.decode(Person.self, from: Data(json.utf8))
        let trust = try #require(person.trust)
        #expect(trust.meetings == 8)
        #expect(trust.count(.zuverlaessig) == 12)
        #expect(trust.count(.puenktlich) == 0)
        #expect(Calendar.current.component(.month, from: trust.memberSince) == 10)
    }

    @Test func abzeichenNamen() {
        #expect(KudosKind.allCases.map(\.label) == ["Zuverlässig", "Freundlich", "Pünktlich"])
        #expect(KudosKind.allCases.map(\.rawValue) == ["zuverlaessig", "freundlich", "puenktlich"])
    }
}
