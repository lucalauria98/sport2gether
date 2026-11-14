import Foundation

/// Frei gewaehlter Treffpunkt statt eines Sportplatzes (E20)
struct Meetpoint: Codable, Equatable, Hashable, Sendable {
    var label: String
    var lat: Double
    var lon: Double
}

struct Activity: Codable, Hashable, Sendable {
    let key: String
    let label: String
    /// Kategorie (E23). Fehlt bei aelter gespeicherten Gegenden.
    var category: String? = nil

    // Gleich ist, was denselben Schluessel hat, auch ohne Kategorie
    static func == (a: Activity, b: Activity) -> Bool { a.key == b.key }
    func hash(into hasher: inout Hasher) { hasher.combine(key) }
}

/// Freizeit statt nur Sport (E23): Sport, Kaffee und Essen, Spiele, ...
struct ActivityCategory: Codable, Hashable, Identifiable, Sendable {
    let key: String
    let label: String
    let emoji: String

    var id: String { key }
    var title: String { "\(emoji) \(label)" }
}

/// GET /api/v1/activities?place_id=
struct ActivitiesResponse: Decodable, Sendable {
    let suggested: [Activity]
    let all: [Activity]
    var categories: [ActivityCategory]? = nil
}

/// Eingabe fuer POST /api/v1/events und PATCH /api/v1/events/:id.
/// Leere freiwillige Felder gehen als null raus, damit Bearbeiten sie leert.
struct EventDraft: Encodable, Equatable {
    var placeID: String?
    var activity: String
    var title: String?
    var description: String?
    var startsAt: Date
    var durationMin: Int
    var maxParticipants: Int?
    var minParticipants: Int?
    var force: Bool?
    /// Nur beim Anlegen: Wiederholung wie im Kalender (E13)
    var recurrence: RecurrencePayload?
    /// Nur beim Anlegen, statt placeID
    var meetpoint: Meetpoint?
    /// Nur beim Anlegen: "link" heisst nur mit Einladungslink
    var visibility: String?
    /// Kategorie (E23), nur bei eigener Aktivitaet, sonst leitet der Server sie ab
    var category: String? = nil
    /// Zielgruppe (E24). Leer heisst fuer alle, beim Aendern leert null.
    var forGenders: [String]? = nil
    var minAge: Int? = nil
    var maxAge: Int? = nil

    enum CodingKeys: String, CodingKey {
        case placeID = "place_id"
        case activity, title, description, force
        case recurrence, category
        case meetpoint, visibility
        case forGenders = "for_genders"
        case minAge = "min_age"
        case maxAge = "max_age"
        case startsAt = "starts_at"
        case durationMin = "duration_min"
        case maxParticipants = "max_participants"
        case minParticipants = "min_participants"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(placeID, forKey: .placeID)
        try c.encode(activity, forKey: .activity)
        try c.encode(title, forKey: .title)
        try c.encode(description, forKey: .description)
        try c.encode(startsAt, forKey: .startsAt)
        try c.encode(durationMin, forKey: .durationMin)
        try c.encode(maxParticipants, forKey: .maxParticipants)
        try c.encode(minParticipants, forKey: .minParticipants)
        try c.encodeIfPresent(force, forKey: .force)
        try c.encodeIfPresent(recurrence, forKey: .recurrence)
        try c.encodeIfPresent(meetpoint, forKey: .meetpoint)
        try c.encodeIfPresent(visibility, forKey: .visibility)
        try c.encodeIfPresent(category, forKey: .category)
        try c.encode(forGenders, forKey: .forGenders)
        try c.encode(minAge, forKey: .minAge)
        try c.encode(maxAge, forKey: .maxAge)
    }
}

@MainActor
@Observable
final class EventFormModel {
    enum Mode {
        case create(placeID: String, placeName: String)
        /// An einem frei gewaehlten Treffpunkt (E20)
        case createAt(Meetpoint)
        case edit(EventDetail)
    }

    /// Auswahl "eigene Aktivitaet" im Picker
    static let customTag = "__eigene__"
    static let durations = [30, 45, 60, 90, 120, 180, 240]

    let mode: Mode
    var activityChoice = ""
    var customActivity = ""
    var title = ""
    var details = ""
    var startsAt: Date
    var durationMin = 90
    var limitMax = false
    var maxParticipants = 10
    var limitMin = false
    var minParticipants = 4
    /// Wiederholen wie im Kalender: Nie, Taeglich, ... Eigene (E13)
    var preset = RepeatPreset.never
    /// Unter "Eigene": Haeufigkeit und alle wie viele
    var customFreq = Frequency.weekly
    var every = 1
    /// Unter "Eigene", monatlich oder jaehrlich
    var monthRule = MonthRule.day
    /// Weitere Wochentage der Serie, etwa Montag zum Dienstag dazu. Der Tag
    /// des ersten Termins ist immer dabei und steht hier nicht drin.
    var extraDays: Set<Int> = []
    /// "Wiederholung beenden" am Tag until
    var endsRepeat = false
    var until: Date
    /// Nur mit Einladungslink: nicht auf der Karte und in keiner Liste (E6)
    var linkOnly = false
    /// Kategorie bei eigener Aktivitaet (E23)
    var customCategory: String?
    /// Zielgruppe (E24)
    var limitAudience = false
    var genders: Set<String> = []
    var minAge: Int?
    var maxAge: Int?

    static let genderChoices: [(key: String, label: String)] = [("female", "Frauen"), ("male", "Männer"), ("diverse", "Divers")]
    static let ages = Array(16...99)

    /// Wochentag des ersten Termins, ISO (1 Montag bis 7 Sonntag)
    var startWeekday: Int { Weekday.iso(of: startsAt) }

    /// Alle Wochentage der Serie, sortiert
    var repeatDays: [Int] { extraDays.union([startWeekday]).sorted() }

    func toggleDay(_ day: Int) {
        guard day != startWeekday else { return }
        if extraDays.contains(day) { extraDays.remove(day) } else { extraDays.insert(day) }
    }

    var isRepeating: Bool { preset != .never }

    /// Haeufigkeit, die gilt: aus der Auswahl oder unter "Eigene"
    var frequency: Frequency? {
        switch preset {
        case .never: nil
        case .daily: .daily
        case .weekly, .biweekly: .weekly
        case .monthly: .monthly
        case .yearly: .yearly
        case .custom: customFreq
        }
    }

    var everyValue: Int {
        switch preset {
        case .biweekly: 2
        case .custom: min(max(every, 1), customFreq.maxEvery)
        default: 1
        }
    }

    var showsWeekdays: Bool { frequency == .weekly }
    var showsMonthRule: Bool { preset == .custom && (customFreq == .monthly || customFreq == .yearly) }

    /// Welche Monatsregeln zum ersten Termin passen
    var monthRuleOptions: [MonthRule] { RecurrenceText.monthRules(for: startsAt) }

    /// Die Monatsregel, die gilt. Passt die gewaehlte nicht mehr zum Datum, der Tag.
    var effectiveMonthRule: MonthRule {
        showsMonthRule && monthRuleOptions.contains(monthRule) ? monthRule : .day
    }

    /// Was an den Server geht
    var recurrence: RecurrencePayload? {
        guard let frequency else { return nil }
        return RecurrencePayload(
            freq: frequency.rawValue,
            every: everyValue,
            weekdays: frequency == .weekly ? repeatDays : nil,
            monthRule: frequency == .monthly || frequency == .yearly ? effectiveMonthRule.rawValue : nil,
            until: endsRepeat ? RecurrenceText.dayString(until) : nil
        )
    }

    /// Vorschau wie auf der Terminseite: "Jeden Montag und Dienstag um 18:00"
    var repetitionSummary: String? {
        guard let frequency else { return nil }
        let time = startsAt.formatted(date: .omitted, time: .shortened)
        let rhythm = RecurrenceText.rhythm(freq: frequency, every: everyValue, days: repeatDays,
                                           monthRule: effectiveMonthRule, start: startsAt)
        return "\(rhythm) um \(time)\(RecurrenceText.until(endsRepeat ? until : nil))"
    }

    var suggested: [Activity] = []
    var all: [Activity] = []
    var categories: [ActivityCategory] = []
    var busy = false
    var error: String?
    var errorField: String?
    var conflicts: [EventSummary] = []

    private let client: APIClient

    init(mode: Mode, client: APIClient = .shared, now: Date = .now) {
        self.mode = mode
        self.client = client
        startsAt = Self.defaultStart(now: now)
        // Vorschlag fuers Ende: drei Monate nach dem ersten Termin
        until = Calendar.current.date(byAdding: .month, value: 3, to: Self.defaultStart(now: now)) ?? now
        if case .edit(let event) = mode { fill(from: event) }
    }

    var isEditing: Bool {
        if case .edit = mode { return true }
        return false
    }

    var placeName: String {
        switch mode {
        case .create(_, let name): name
        case .createAt(let meetpoint): meetpoint.label
        case .edit(let event): event.place.name
        }
    }

    /// Leer bei einem neuen Treffpunkt
    var placeID: String {
        switch mode {
        case .create(let id, _): id
        case .createAt: ""
        case .edit(let event): event.place.id
        }
    }

    var meetpoint: Meetpoint? {
        if case .createAt(let meetpoint) = mode { return meetpoint }
        return nil
    }

    /// Die gewaehlte Aktivitaet als Text, wie die Webseite sie speichert.
    var activity: String {
        activityChoice == Self.customTag
            ? customActivity.trimmingCharacters(in: .whitespacesAndNewlines)
            : activityChoice
    }

    var canSave: Bool { !activity.isEmpty && !busy }

    /// Was im Formular neben "Was macht ihr?" steht.
    var activityDisplay: String {
        if activityChoice.isEmpty { return "Bitte wählen" }
        if activityChoice == Self.customTag { return "Eigene Eingabe" }
        return activityChoice
    }

    /// Aktivitaeten, die nicht schon vorgeschlagen sind.
    var others: [Activity] {
        let shown = Set(suggested.map(\.label))
        return all.filter { !shown.contains($0.label) }
    }

    /// Treffer fuer die Suche in der Auswahl
    static func filter(_ list: [Activity], _ query: String) -> [Activity] {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return list }
        return list.filter { $0.label.localizedCaseInsensitiveContains(q) }
    }

    var durationChoices: [Int] {
        Self.durations.contains(durationMin) ? Self.durations : (Self.durations + [durationMin]).sorted()
    }

    /// Vorschlag fuer den Beginn: volle Stunde, eine nach der naechsten
    /// (15:40 wird 17:00). Laege das nach 20 Uhr oder vor 8 Uhr, dann der
    /// naechste Abend um 18 Uhr, denn nachts verabredet sich niemand.
    static func defaultStart(now: Date, calendar: Calendar = .current) -> Date {
        let hourStart = calendar.dateInterval(of: .hour, for: now)?.start ?? now
        let candidate = calendar.date(byAdding: .hour, value: 2, to: hourStart) ?? now
        let hour = calendar.component(.hour, from: candidate)
        if (8...20).contains(hour) { return candidate }
        let today18 = calendar.date(bySettingHour: 18, minute: 0, second: 0, of: now) ?? candidate
        return today18 > now ? today18 : calendar.date(byAdding: .day, value: 1, to: today18) ?? candidate
    }

    static func durationLabel(_ minutes: Int) -> String {
        switch minutes {
        case ..<60: "\(minutes) Minuten"
        case 60: "1 Stunde"
        default:
            minutes % 60 == 0
                ? "\(minutes / 60) Stunden"
                : "\((Double(minutes) / 60).formatted(.number.precision(.fractionLength(1)))) Stunden"
        }
    }

    func error(for fields: String...) -> String? {
        guard let errorField, fields.contains(errorField) else { return nil }
        return error
    }

    /// Fehler ohne passendes Feld stehen oben.
    var generalError: String? {
        let known = ["activity", "title", "description", "starts_at", "duration_min",
                     "max_participants", "min_participants", "recurrence", "repeat", "category", "audience"]
        guard let error else { return nil }
        if let errorField, known.contains(errorField) { return nil }
        return error
    }

    func loadActivities() async {
        guard all.isEmpty else { return }
        do {
            let path = placeID.isEmpty ? "/api/v1/activities" : "/api/v1/activities?place_id=\(placeID)"
            let response: ActivitiesResponse = try await client.get(path)
            suggested = response.suggested
            all = response.all
            categories = response.categories ?? []
            if activityChoice.isEmpty, !isEditing, let first = suggested.first {
                activityChoice = first.label
            }
            // Aeltere Termine speichern manchmal den Schluessel statt des Namens
            if let byKey = response.all.first(where: { $0.key == activityChoice }) {
                activityChoice = byKey.label
            }
            if isEditing, activityChoice != Self.customTag,
               !response.all.contains(where: { $0.label == activityChoice }) {
                customActivity = activityChoice
                activityChoice = Self.customTag
            }
        } catch {
            // Ohne Liste geht es mit eigener Eingabe weiter
            if activityChoice.isEmpty { activityChoice = Self.customTag }
        }
    }

    func draft(force: Bool = false) -> EventDraft {
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDetails = details.trimmingCharacters(in: .whitespacesAndNewlines)
        return EventDraft(
            placeID: isEditing || placeID.isEmpty ? nil : placeID,
            activity: activity,
            title: trimmedTitle.isEmpty ? nil : trimmedTitle,
            description: trimmedDetails.isEmpty ? nil : trimmedDetails,
            startsAt: startsAt,
            durationMin: durationMin,
            maxParticipants: limitMax ? maxParticipants : nil,
            minParticipants: limitMin ? minParticipants : nil,
            force: isEditing ? nil : force,
            recurrence: isEditing ? nil : recurrence,
            meetpoint: isEditing ? nil : meetpoint,
            visibility: isEditing ? nil : (linkOnly ? "link" : "public"),
            category: activityChoice == Self.customTag ? customCategory : nil,
            forGenders: limitAudience && !genders.isEmpty ? Self.genderChoices.map(\.key).filter(genders.contains) : nil,
            minAge: limitAudience ? minAge : nil,
            maxAge: limitAudience ? maxAge : nil
        )
    }

    /// Speichert. Gibt den Termin zurueck, oder nil bei Fehler oder Konflikt.
    func save(force: Bool = false) async -> EventDetail? {
        guard canSave else { return nil }
        busy = true
        defer { busy = false }
        error = nil
        errorField = nil
        do {
            let saved: EventDetail
            switch mode {
            case .create, .createAt:
                saved = try await client.post("/api/v1/events", body: draft(force: force))
            case .edit(let event):
                saved = try await client.patch("/api/v1/events/\(event.id)", body: draft())
            }
            conflicts = []
            return saved
        } catch APIError.conflict(_, let events) {
            conflicts = events
            return nil
        } catch {
            self.error = error.localizedDescription
            errorField = (error as? APIError)?.field
            return nil
        }
    }

    private func fill(from event: EventDetail) {
        activityChoice = event.activity
        title = event.customTitle ?? ""
        details = event.description ?? ""
        startsAt = event.startsAt
        durationMin = event.durationMin
        if let max = event.maxParticipants {
            limitMax = true
            maxParticipants = max
        }
        if let min = event.minParticipants {
            limitMin = true
            minParticipants = min
        }
        customCategory = event.category
        if let audience = event.audience {
            limitAudience = true
            genders = Set(audience.genders)
            minAge = audience.minAge
            maxAge = audience.maxAge
        }
    }

    /// "Nur für Frauen, 25 bis 40 Jahre" wie auf der Terminseite, oder nil
    var audienceSummary: String? {
        guard limitAudience else { return nil }
        var parts: [String] = []
        let names = Self.genderChoices.filter { genders.contains($0.key) }
            .map { $0.key == "diverse" ? "diverse Menschen" : $0.label }
        if !names.isEmpty && names.count < Self.genderChoices.count {
            parts.append("Nur für " + (names.count == 1 ? names[0] : names.dropLast().joined(separator: ", ") + " und " + names.last!))
        }
        switch (minAge, maxAge) {
        case let (min?, max?): parts.append("\(min) bis \(max) Jahre")
        case let (min?, nil): parts.append("ab \(min) Jahren")
        case let (nil, max?): parts.append("bis \(max) Jahre")
        default: break
        }
        guard !parts.isEmpty else { return nil }
        let text = parts.joined(separator: ", ")
        return text.prefix(1).uppercased() + text.dropFirst()
    }
}
