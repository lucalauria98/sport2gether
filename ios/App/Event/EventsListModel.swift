import Foundation

/// Termin in der Liste aller Termine (GET /api/v1/events).
struct EventListItem: Decodable, Identifiable, Equatable, Sendable {
    struct PlaceRef: Decodable, Equatable, Sendable {
        let id: String
        let name: String
    }

    let id: String
    let title: String
    var activity: String = ""
    let activityLabel: String
    let startsAt: Date
    let going: Int
    let maxParticipants: Int?
    let place: PlaceRef
    var status: String = "active"
    /// Nur bei "Meine Termine": in, waiting oder nil
    var myStatus: String? = nil
    /// Nur bei "Meine Termine": selbst angelegt
    var isMine: Bool? = nil
    /// Nur bei "In deiner Naehe": Entfernung zur naechsten Gegend
    var distanceM: Int? = nil
    /// Nur bei "Meine Termine": neue Nachrichten im Gruppenchat
    var chatUnread: Int = 0
    /// Kategorie (E23), fuer die Filterleiste
    var category: String? = nil
    var categoryLabel: String? = nil
    /// Zielgruppe als Satz, etwa "Nur für Frauen, 25 bis 40 Jahre" (E24)
    var audience: String? = nil

    var isCancelled: Bool { status == "cancelled" }

    enum CodingKeys: String, CodingKey {
        case id, title, going, place, status, activity
        case activityLabel = "activity_label"
        case startsAt = "starts_at"
        case maxParticipants = "max_participants"
        case myStatus = "my_status"
        case isMine = "is_mine"
        case distanceM = "distance_m"
        case chatUnread = "chat_unread"
        case category, audience
        case categoryLabel = "category_label"
    }

    init(id: String, title: String, activityLabel: String, startsAt: Date, going: Int,
         maxParticipants: Int?, place: PlaceRef, status: String = "active",
         myStatus: String? = nil, isMine: Bool? = nil, distanceM: Int? = nil) {
        self.id = id
        self.title = title
        self.activityLabel = activityLabel
        self.startsAt = startsAt
        self.going = going
        self.maxParticipants = maxParticipants
        self.place = place
        self.status = status
        self.myStatus = myStatus
        self.isMine = isMine
        self.distanceM = distanceM
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = try c.decode(String.self, forKey: .title)
        activity = try c.decodeIfPresent(String.self, forKey: .activity) ?? ""
        activityLabel = try c.decode(String.self, forKey: .activityLabel)
        startsAt = try c.decode(Date.self, forKey: .startsAt)
        going = try c.decode(Int.self, forKey: .going)
        maxParticipants = try c.decodeIfPresent(Int.self, forKey: .maxParticipants)
        place = try c.decode(PlaceRef.self, forKey: .place)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "active"
        myStatus = try c.decodeIfPresent(String.self, forKey: .myStatus)
        isMine = try c.decodeIfPresent(Bool.self, forKey: .isMine)
        distanceM = try c.decodeIfPresent(Int.self, forKey: .distanceM)
        chatUnread = try c.decodeIfPresent(Int.self, forKey: .chatUnread) ?? 0
        category = try c.decodeIfPresent(String.self, forKey: .category)
        categoryLabel = try c.decodeIfPresent(String.self, forKey: .categoryLabel)
        audience = try c.decodeIfPresent(String.self, forKey: .audience)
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

/// Welche Termine die Liste zeigt.
enum EventsScope: String, CaseIterable, Identifiable {
    case upcoming = "Demnächst"
    case mine = "Meine"

    var id: Self { self }

    var path: String {
        switch self {
        case .upcoming: "/api/v1/events"
        case .mine: "/api/v1/me/events"
        }
    }
}

@MainActor
@Observable
final class EventsListModel {
    var state: LoadState<[EventDay]> = .loading
    let scope: EventsScope
    private let client: APIClient
    private var loaded = false

    init(scope: EventsScope = .upcoming, client: APIClient = .shared) {
        self.scope = scope
        self.client = client
    }

    /// Laedt neu. Ist schon etwas da, bleibt es stehen, bis die Antwort kommt.
    func load() async {
        if !loaded { state = .loading }
        do {
            let list: EventList = try await client.get(scope.path)
            state = .loaded(EventDay.group(list.events))
            loaded = true
        } catch {
            if !loaded { state = .from(error) }
        }
    }

    /// Nach dem Abmelden: Meine Termine vergessen.
    func reset() {
        loaded = false
        state = .loading
    }
}
