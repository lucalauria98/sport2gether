import Foundation

/// Termin in der Liste aller Termine (GET /api/v1/events).
struct EventListItem: Decodable, Identifiable, Equatable, Sendable {
    struct PlaceRef: Decodable, Equatable, Sendable {
        let id: String
        let name: String
    }

    let id: String
    let title: String
    let activityLabel: String
    let startsAt: Date
    let going: Int
    let maxParticipants: Int?
    let place: PlaceRef

    enum CodingKeys: String, CodingKey {
        case id, title, going, place
        case activityLabel = "activity_label"
        case startsAt = "starts_at"
        case maxParticipants = "max_participants"
    }
}

struct EventList: Decodable, Sendable {
    let events: [EventListItem]
}

/// Termine eines Tages, fuer die Abschnitte der Liste.
struct EventDay: Identifiable, Equatable {
    let day: Date
    let events: [EventListItem]
    var id: Date { day }

    /// "Heute", "Morgen" oder "Freitag, 14. Nov."
    func title(now: Date = .now, calendar: Calendar = .current) -> String {
        if calendar.isDate(day, inSameDayAs: now) { return "Heute" }
        if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now),
           calendar.isDate(day, inSameDayAs: tomorrow) { return "Morgen" }
        return day.formatted(.dateTime.weekday(.wide).day().month(.abbreviated))
    }

    /// Gruppiert nach Kalendertag, Reihenfolge wie vom Server (nach Beginn).
    static func group(_ events: [EventListItem], calendar: Calendar = .current) -> [EventDay] {
        var days: [EventDay] = []
        for event in events {
            let day = calendar.startOfDay(for: event.startsAt)
            if let last = days.last, last.day == day {
                days[days.count - 1] = EventDay(day: day, events: last.events + [event])
            } else {
                days.append(EventDay(day: day, events: [event]))
            }
        }
        return days
    }
}

@MainActor
@Observable
final class EventsListModel {
    var state: LoadState<[EventDay]> = .loading
    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
    }

    func load() async {
        do {
            let list: EventList = try await client.get("/api/v1/events")
            state = .loaded(EventDay.group(list.events))
        } catch {
            state = .from(error)
        }
    }
}
