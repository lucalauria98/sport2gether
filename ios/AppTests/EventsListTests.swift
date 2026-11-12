import Foundation
import Testing
@testable import App

struct EventsListTests {
    var calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return c
    }()

    func item(_ id: String, _ iso: String) -> EventListItem {
        EventListItem(
            id: id, title: "Fußball", activityLabel: "Fußball",
            startsAt: ISO8601DateFormatter().date(from: iso)!,
            going: 1, maxParticipants: nil,
            place: .init(id: "p", name: "Bolzplatz")
        )
    }

    @Test func terminlisteWirdGelesen() throws {
        let json = Data(#"""
        {"events":[{"id":"e1","title":"Fußball","activity":"Fußball","activity_label":"Fußball",
        "starts_at":"2026-11-13T07:00:00Z","going":2,"max_participants":null,"status":"active",
        "place":{"id":"p1","name":"Dickenbusch"}}]}
        """#.utf8)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let list = try decoder.decode(EventList.self, from: json)
        #expect(list.events.first?.place.name == "Dickenbusch")
        #expect(list.events.first?.going == 2)
    }

    @Test func gruppiertNachKalendertag() {
        let days = EventDay.group([
            item("a", "2026-11-13T07:00:00Z"),
            item("b", "2026-11-13T17:00:00Z"),
            item("c", "2026-11-14T10:00:00Z"),
        ], calendar: calendar)
        #expect(days.count == 2)
        #expect(days[0].events.map(\.id) == ["a", "b"])
        #expect(days[1].events.map(\.id) == ["c"])
    }

    @Test func heuteUndMorgen() {
        let now = ISO8601DateFormatter().date(from: "2026-11-12T12:00:00Z")!
        let today = EventDay(day: calendar.startOfDay(for: now), events: [])
        let tomorrow = EventDay(day: calendar.date(byAdding: .day, value: 1, to: today.day)!, events: [])
        #expect(today.title(now: now, calendar: calendar) == "Heute")
        #expect(tomorrow.title(now: now, calendar: calendar) == "Morgen")
    }
}
