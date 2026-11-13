import Foundation
import Testing
@testable import App

/// Gruppenchat pro Termin und Folgen (KONZEPT E21, E6).
@MainActor
@Suite(.serialized)
struct GruppenchatUndFolgenTests {
    let stub = StubServer()

    static let thread = #"""
    {"member":true,"series":true,"count":2,"messages":[
      {"id":"m1","author":{"id":"u2","name":"Ben"},"body":"Bringt jemand einen Ball mit?",
       "created_at":"2026-11-13T17:00:00Z","mine":false,"can_delete":true},
      {"id":"m2","author":null,"body":"Ich","created_at":"2026-11-13T17:01:00Z","mine":false,"can_delete":false}]}
    """#

    static let person = #"""
    {"id":"u2","name":"Ben","is_me":false,"i_follow":true,"follows_me":true,"friends":true,
     "followers":3,"following":1,"events":[
      {"id":"e1","title":"Kick","activity":"Fußball","activity_label":"Fußball","starts_at":"2026-11-14T17:00:00Z",
       "going":2,"max_participants":null,"status":"active","place":{"id":"p1","name":"Bolz"}}]}
    """#

    // MARK: Gruppenchat

    @Test func chatWirdGelesen() async {
        stub.respond("GET /api/v1/events/e1/chat", 200, Self.thread)
        let model = ChatModel(eventID: "e1", client: stub.client(token: "t"))
        await model.load()
        #expect(model.thread?.member == true)
        #expect(model.thread?.series == true)
        #expect(model.messages.map(\.body) == ["Bringt jemand einen Ball mit?", "Ich"])
        #expect(model.messages[1].authorName == "Gelöschtes Konto")
        #expect(model.messages[0].canDelete)
    }

    @Test func sendenHaengtAnUndLeertDasFeld() async throws {
        stub.respond("GET /api/v1/events/e1/chat", 200, Self.thread)
        stub.respond("POST /api/v1/events/e1/chat", 201, #"""
        {"id":"m3","author":{"id":"u1","name":"Ana"},"body":"Ich hab einen","created_at":"2026-11-13T17:02:00Z","mine":true,"can_delete":true}
        """#)
        let model = ChatModel(eventID: "e1", client: stub.client(token: "t"))
        await model.load()
        model.draft = "  "
        #expect(!model.canSend)
        model.draft = " Ich hab einen \n"
        #expect(await model.send())
        #expect(model.draft.isEmpty)
        #expect(model.messages.last?.mine == true)
        #expect(model.messages.count == 3)

        let sent = try #require(StubServer.body(of: stub.seen.last))
        #expect(try JSONDecoder().decode([String: String].self, from: sent) == ["body": "Ich hab einen"])
    }

    @Test func ohneZusageKeinSchreiben() async {
        stub.respond("GET /api/v1/events/e1/chat", 200, #"{"member":false,"series":false,"count":4,"messages":[]}"#)
        stub.respond("POST /api/v1/events/e1/chat", 403, #"{"error":"Sag zu, um mitzuschreiben.","field":"body"}"#)
        let model = ChatModel(eventID: "e1", client: stub.client(token: "t"))
        await model.load()
        #expect(model.thread?.member == false)
        #expect(model.thread?.count == 4)
        model.draft = "Hallo"
        #expect(await model.send() == false)
        #expect(model.error == "Sag zu, um mitzuschreiben.")
        #expect(model.draft == "Hallo", "Text bleibt stehen")
    }

    @Test func loeschenNimmtDieNachrichtRaus() async {
        stub.respond("GET /api/v1/events/e1/chat", 200, Self.thread)
        stub.respond("DELETE /api/v1/chat/m1", 200, #"{"ok":true}"#)
        let model = ChatModel(eventID: "e1", client: stub.client(token: "t"))
        await model.load()
        await model.delete(model.messages[0])
        #expect(model.messages.map(\.id) == ["m2"])
    }

    @Test func terminZeigtNeueNachrichten() throws {
        let json = AnmeldenUndZusagenTests.eventJSON.replacingOccurrences(
            of: #""creator":{"name":"Mira"}"#,
            with: #""creator":{"id":"u1","name":"Mira"},"chat":{"member":true,"series":true,"count":5,"unread":2}"#)
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(json.utf8))
        #expect(event.chat == EventDetail.Chat(member: true, series: true, count: 5, unread: 2))
        #expect(event.creator.id == "u1")
    }

    @Test func meineTermineMitNeuenNachrichten() throws {
        let json = #"""
        {"events":[{"id":"e1","title":"Kick","activity":"Fußball","activity_label":"Fußball",
          "starts_at":"2026-11-14T17:00:00Z","going":2,"max_participants":null,"status":"active",
          "place":{"id":"p1","name":"Bolz"},"my_status":"in","is_mine":false,"chat_unread":3},
         {"id":"e2","title":"Lauf","activity":"Laufen","activity_label":"Laufen",
          "starts_at":"2026-11-15T17:00:00Z","going":1,"max_participants":null,"status":"active",
          "place":{"id":"p2","name":"Park"},"my_status":null,"is_mine":true}]}
        """#
        let list = try APIClient.decoder.decode(EventList.self, from: Data(json.utf8))
        #expect(list.events.map(\.chatUnread) == [3, 0])
    }

    @Test func zahlAmTab() async {
        stub.respond("GET /api/v1/me/events", 200, #"""
        {"events":[{"id":"e1","title":"Kick","activity_label":"Fußball","starts_at":"2026-11-14T17:00:00Z",
          "going":2,"max_participants":null,"place":{"id":"p1","name":"Bolz"},"chat_unread":3},
         {"id":"e2","title":"Lauf","activity_label":"Laufen","starts_at":"2026-11-15T17:00:00Z",
          "going":1,"max_participants":null,"place":{"id":"p2","name":"Park"},"chat_unread":1}]}
        """#)
        let unread = UnreadChats(client: stub.client(token: "t"))
        await unread.refresh(signedIn: true)
        #expect(unread.count == 4)
        await unread.refresh(signedIn: false)
        #expect(unread.count == 0)
    }

    @Test func nachrichtMelden() {
        let target = ReportTarget.message(id: "m1", author: "Ben")
        #expect(target.type == "comment")
        #expect(target.targetID == "m1")
        #expect(target.heading == "Nachricht von Ben melden")
    }

    // MARK: Folgen

    @Test func personWirdGelesen() async {
        stub.respond("GET /api/v1/users/u2", 200, Self.person)
        let model = PersonModel(id: "u2", client: stub.client())
        await model.load()
        let person = model.person
        #expect(person?.friends == true)
        #expect(person?.events.first?.place.name == "Bolz")
        #expect(person?.followers == 3)
    }

    @Test func folgenUndEntfolgen() async {
        let notFollowing = Self.person
            .replacingOccurrences(of: #""i_follow":true"#, with: #""i_follow":false"#)
            .replacingOccurrences(of: #""friends":true"#, with: #""friends":false"#)
        stub.respond("GET /api/v1/users/u2", 200, notFollowing)
        stub.respond("POST /api/v1/users/u2/follow", 200, Self.person)
        stub.respond("DELETE /api/v1/users/u2/follow", 200, notFollowing)
        let model = PersonModel(id: "u2", client: stub.client(token: "t"))
        await model.load()
        #expect(model.person?.iFollow == false)
        #expect(await model.setFollowing(true))
        #expect(model.person?.friends == true)
        #expect(stub.seen.last?.httpMethod == "POST")
        #expect(await model.setFollowing(false))
        #expect(model.person?.iFollow == false)
        #expect(stub.seen.last?.httpMethod == "DELETE")
    }

    @Test func folgenListen() throws {
        let json = #"""
        {"following":[{"id":"u2","name":"Ben","friends":true}],
         "followers":[{"id":"u2","name":"Ben","friends":true},{"id":"u3","name":"Cem","friends":false}]}
        """#
        let lists = try APIClient.decoder.decode(FollowLists.self, from: Data(json.utf8))
        #expect(lists.following.map(\.name) == ["Ben"])
        #expect(lists.followers.filter(\.friends).count == 1)
    }
}
