import Foundation

struct EventPlace: Decodable, Equatable, Sendable {
    let id: String
    let name: String
    let lat: Double
    let lon: Double
    /// Frei gewaehlter Treffpunkt statt Sportplatz (E20)
    var meetpoint: Bool? = nil
}

struct Participant: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let status: String
    let message: String?
    /// Nach dem Termin (E22): da gewesen? Nur fuer die Person, die angelegt hat.
    var attended: Bool? = nil
    /// Darf ich dieser Person ein Abzeichen geben?
    var canKudos: Bool? = nil
    /// Abzeichen, die ich ihr bei diesem Termin gegeben habe
    var myKudos: [String]? = nil

    var isWaiting: Bool { status == "waiting" }

    enum CodingKeys: String, CodingKey {
        case id, name, status, message, attended
        case canKudos = "can_kudos"
        case myKudos = "my_kudos"
    }
}

/// Abzeichen nach einem gemeinsamen Termin, nur positiv (E22)
enum KudosKind: String, CaseIterable, Identifiable, Sendable {
    case zuverlaessig, freundlich, puenktlich

    var id: Self { self }

    var label: String {
        switch self {
        case .zuverlaessig: "Zuverlässig"
        case .freundlich: "Freundlich"
        case .puenktlich: "Pünktlich"
        }
    }
}

/// GET /api/v1/events/:id, auch die Antwort auf Zusagen, Absagen, Aendern.
struct EventDetail: Decodable, Equatable, Sendable {
    struct Creator: Decodable, Equatable, Sendable {
        /// Leer, wenn das Konto geloescht wurde
        var id: String? = nil
        let name: String
    }

    /// Zielgruppe (E24): fuer wen der Termin ist
    struct Audience: Decodable, Equatable, Sendable {
        let genders: [String]
        let minAge: Int?
        let maxAge: Int?
        /// "Nur für Frauen, 25 bis 40 Jahre"
        let label: String

        enum CodingKeys: String, CodingKey {
            case genders, label
            case minAge = "min_age"
            case maxAge = "max_age"
        }
    }

    /// Nach dem Termin (E22): darf ich bestaetigen, wer da war, und ist es schon passiert?
    struct After: Decodable, Equatable, Sendable {
        let canConfirm: Bool
        let confirmed: Bool

        enum CodingKeys: String, CodingKey {
            case canConfirm = "can_confirm"
            case confirmed
        }
    }

    /// Gruppenchat auf einen Blick (E21)
    struct Chat: Decodable, Equatable, Sendable {
        let member: Bool
        let series: Bool
        let count: Int
        let unread: Int
    }

    /// Serie, zu der der Termin gehoert (E13)
    struct Series: Decodable, Equatable, Sendable {
        let id: String
        let intervalWeeks: Int
        let status: String
        let label: String
        /// Feste Adresse der Serie, fuehrt immer zum naechsten Termin (Aushang)
        var sharePath: String? = nil
        /// "Jeden Montag und Dienstag", ohne Uhrzeit
        var daysLabel: String? = nil
        /// ISO-Wochentage, 1 Montag bis 7 Sonntag
        var weekdays: [Int]? = nil

        var isActive: Bool { status == "active" }
        var isPaused: Bool { status == "paused" }

        enum CodingKeys: String, CodingKey {
            case id, status, label
            case intervalWeeks = "interval_weeks"
            case sharePath = "share_path"
            case daysLabel = "days_label"
            case weekdays
        }
    }

    let id: String
    let title: String
    let customTitle: String?
    let activity: String
    let activityLabel: String
    let startsAt: Date
    let durationMin: Int
    let description: String?
    let place: EventPlace
    let creator: Creator
    let going: Int
    let maxParticipants: Int?
    let minParticipants: Int?
    let waiting: Int
    let status: String
    let cancelReason: String?
    let ended: Bool
    var series: Series? = nil
    var chat: Chat? = nil
    var after: After? = nil
    /// Kategorie (E23)
    var category: String? = nil
    var categoryLabel: String? = nil
    var audience: Audience? = nil
    /// Warum ich nicht zusagen kann, etwa "Nur für Frauen." oder was im Profil fehlt
    var audienceProblem: String? = nil
    var visibility: String?
    /// Pfad auf der Webseite zum Teilen, bei "nur mit Link" geheim
    var sharePath: String? = nil
    let signedIn: Bool
    let myStatus: String?
    let canEdit: Bool
    let participants: [Participant]

    var isCancelled: Bool { status == "cancelled" }
    var isLinkOnly: Bool { visibility == "link" }
    var endsAt: Date { startsAt.addingTimeInterval(TimeInterval(durationMin * 60)) }
    var isFull: Bool { maxParticipants.map { going >= $0 } ?? false }
    var isGoing: Bool { myStatus == "in" }
    var isWaiting: Bool { myStatus == "waiting" }
    /// Kann man noch zusagen oder absagen?
    var isOpen: Bool { !isCancelled && !ended }

    /// Platz auf der Warteliste, 1 ist der Naechste.
    func waitingPosition(of userID: String?) -> Int? {
        guard let userID else { return nil }
        let queue = participants.filter(\.isWaiting)
        return queue.firstIndex { $0.id == userID }.map { $0 + 1 }
    }

    enum CodingKeys: String, CodingKey {
        case id, title, activity, description, place, creator, going, waiting, status, ended, participants, series, chat, after, category, audience
        case categoryLabel = "category_label"
        case audienceProblem = "audience_problem"
        case customTitle = "custom_title"
        case activityLabel = "activity_label"
        case startsAt = "starts_at"
        case durationMin = "duration_min"
        case maxParticipants = "max_participants"
        case minParticipants = "min_participants"
        case cancelReason = "cancel_reason"
        case signedIn = "signed_in"
        case myStatus = "my_status"
        case canEdit = "can_edit"
        case visibility
        case sharePath = "share_path"
    }
}

/// "Freitag, 14. November" und "18:00–19:30 Uhr"
enum EventTime {
    static func day(_ date: Date) -> String {
        date.formatted(.dateTime.weekday(.wide).day().month(.wide))
    }

    static func range(_ start: Date, _ end: Date) -> String {
        let time = Date.FormatStyle(date: .omitted, time: .shortened)
        return "\(start.formatted(time))–\(end.formatted(time)) Uhr"
    }
}

@MainActor
@Observable
final class EventModel {
    var state: LoadState<EventDetail> = .loading
    var busy = false
    /// Fehler einer Aktion (Zusagen, Absagen), die Seite bleibt sichtbar.
    var actionError: String?

    private let client: APIClient
    let id: String

    init(id: String, client: APIClient = .shared) {
        self.id = id
        self.client = client
    }

    var event: EventDetail? {
        if case .loaded(let event) = state { return event }
        return nil
    }

    /// Laedt neu. Ist schon etwas da, bleibt es stehen, bis die Antwort kommt.
    func load() async {
        if event == nil { state = .loading }
        do {
            state = .loaded(try await client.get("/api/v1/events/\(id)"))
        } catch {
            if event == nil || isGone(error) { state = .from(error) }
        }
    }

    func join() async -> Bool { await act("join") }
    func leave() async -> Bool { await act("leave") }

    func cancel(reason: String) async -> Bool {
        let trimmed = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        return await act("cancel", body: trimmed.isEmpty ? [:] : ["reason": trimmed])
    }

    /// Serie beenden oder nach einer Pause wieder starten, dann neu laden.
    func series(_ action: String) async -> Bool {
        guard let id = event?.series?.id, !busy else { return false }
        busy = true
        do {
            let _: OKResponse = try await client.post("/api/v1/series/\(id)/\(action)")
            actionError = nil
            busy = false
            await load()
            return true
        } catch {
            actionError = error.localizedDescription
            busy = false
            return false
        }
    }

    /// Nach dem Termin bestaetigen, wer da war (E22). present: Ids derer, die da waren.
    func confirmAttendance(present: [String]) async -> Bool {
        await send("attendance", body: AttendanceBody(present: present))
    }

    /// Abzeichen fuer eine Person setzen, genau diese Arten (E22).
    func setKudos(for personID: String, kinds: [KudosKind]) async -> Bool {
        await send("kudos", body: KudosBody(to: personID, kinds: kinds.map(\.rawValue)))
    }

    private func send(_ action: String, body: some Encodable & Sendable) async -> Bool {
        guard !busy else { return false }
        busy = true
        defer { busy = false }
        do {
            state = .loaded(try await client.post("/api/v1/events/\(id)/\(action)", body: body))
            actionError = nil
            return true
        } catch {
            actionError = error.localizedDescription
            return false
        }
    }

    /// Nach dem Bearbeiten kommt der Termin schon vom Formular.
    func replace(with event: EventDetail) {
        state = .loaded(event)
    }

    private func act(_ action: String, body: [String: String] = [:]) async -> Bool {
        guard !busy else { return false }
        busy = true
        defer { busy = false }
        do {
            state = .loaded(try await client.post("/api/v1/events/\(id)/\(action)", body: body))
            actionError = nil
            return true
        } catch {
            actionError = error.localizedDescription
            if isGone(error) { state = .gone }
            return false
        }
    }

    private func isGone(_ error: Error) -> Bool {
        if case APIError.server(404, _, _) = error { return true }
        return false
    }
}

private struct AttendanceBody: Encodable, Sendable {
    let present: [String]
}

private struct KudosBody: Encodable, Sendable {
    let to: String
    let kinds: [String]
}

extension EventDetail {
    /// Adresse zum Teilen, auf der Webseite. Bei "nur mit Link" die geheime.
    var shareURL: URL? {
        sharePath.map(AppConfig.webPage(path:))
    }

    /// Text beim Einladen, etwa fuer WhatsApp
    var inviteText: String {
        "Kommst du mit? \(title), \(EventTime.day(startsAt)), \(startsAt.formatted(date: .omitted, time: .shortened)) Uhr, \(place.name)"
    }
}
