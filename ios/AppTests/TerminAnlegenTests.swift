import Foundation
import Testing
@testable import App

/// Scheibe 3: Termin anlegen und bearbeiten.
@MainActor
@Suite(.serialized)
struct TerminAnlegenTests {
    var calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return c
    }()

    func date(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    @Test func entwurfSchicktLeereFelderAlsNull() throws {
        let draft = EventDraft(
            placeID: "p1", activity: "Fußball", title: nil, description: nil,
            startsAt: date("2026-11-13T17:00:00Z"), durationMin: 90,
            maxParticipants: nil, minParticipants: 4, force: false)
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(draft)) as! [String: Any]
        #expect(json["place_id"] as? String == "p1")
        #expect(json["starts_at"] as? String == "2026-11-13T17:00:00Z")
        #expect(json["duration_min"] as? Int == 90)
        #expect(json["min_participants"] as? Int == 4)
        #expect(json["max_participants"] is NSNull)
        #expect(json["title"] is NSNull)
        #expect(json["force"] as? Bool == false)
        #expect(json["recurrence"] == nil, "Ohne Wiederholung kein Feld")
    }

    /// Dienstag, 17.11.2026, 18:00 in Berlin
    static let tuesday = ISO8601DateFormatter().date(from: "2026-11-17T17:00:00Z")!

    static func recurrence(_ model: EventFormModel) throws -> [String: Any]? {
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        return json["recurrence"] as? [String: Any]
    }

    @Test func alle2WochenWieImKalender() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"))
        model.activityChoice = "Fußball"
        model.startsAt = Self.tuesday
        model.preset = .biweekly
        let rec = try #require(try Self.recurrence(model))
        #expect(rec["freq"] as? String == "weekly")
        #expect(rec["every"] as? Int == 2)
        #expect(rec["weekdays"] as? [Int] == [2])
        #expect(rec["until"] == nil)
        #expect(model.repetitionSummary?.hasPrefix("Jeden zweiten Dienstag um ") == true)
    }

    /// Mehrere Wochentage: der Tag des ersten Termins ist immer dabei
    @Test func wiederholungAnMehrerenTagen() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"))
        model.activityChoice = "Fußball"
        model.startsAt = Self.tuesday
        #expect(model.startWeekday == 2)
        model.preset = .weekly
        model.toggleDay(1)
        model.toggleDay(2) // fest, laesst sich nicht abwaehlen
        #expect(model.repeatDays == [1, 2])
        #expect(model.repetitionSummary?.hasPrefix("Jeden Montag und Dienstag um ") == true)
        #expect(try Self.recurrence(model)?["weekdays"] as? [Int] == [1, 2])

        model.preset = .never
        #expect(try Self.recurrence(model) == nil, "Ohne Wiederholung kein Feld")
    }

    /// Eigene: alle 2 Monate am dritten Dienstag, mit Ende
    @Test func eigeneWiederholungMitEnde() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"))
        model.activityChoice = "Fußball"
        model.startsAt = Self.tuesday // 17.11. ist der dritte Dienstag
        model.preset = .custom
        model.customFreq = .monthly
        model.every = 2
        #expect(model.monthRuleOptions == [.day, .nth])
        model.monthRule = .nth
        model.endsRepeat = true
        model.until = ISO8601DateFormatter().date(from: "2027-03-31T10:00:00Z")!
        let rec = try #require(try Self.recurrence(model))
        #expect(rec["freq"] as? String == "monthly")
        #expect(rec["every"] as? Int == 2)
        #expect(rec["month_rule"] as? String == "nth")
        #expect(rec["until"] as? String == "2027-03-31")
        #expect(rec["weekdays"] == nil)
        #expect(model.repetitionSummary?.hasPrefix("Alle 2 Monate am dritten Dienstag um ") == true)
        #expect(model.repetitionSummary?.hasSuffix(", bis 31. März 2027") == true)

        // Zu grosser Abstand wird begrenzt, unpassende Monatsregel faellt auf den Tag zurueck
        model.customFreq = .yearly
        model.every = 9
        #expect(model.everyValue == 5)
        model.monthRule = .last
        #expect(model.effectiveMonthRule == .day)
    }

    @Test func beschriftungWieAufDemServer() {
        let start = ISO8601DateFormatter().date(from: "2026-11-07T09:00:00Z")! // Samstag, 7.11.
        #expect(Weekday.label(days: [2], every: 1) == "Jeden Dienstag")
        #expect(Weekday.label(days: [2], every: 2) == "Jeden zweiten Dienstag")
        #expect(Weekday.label(days: [1, 3, 5], every: 1) == "Jeden Montag, Mittwoch und Freitag")
        #expect(Weekday.label(days: [1, 3], every: 2) == "Alle zwei Wochen Montag und Mittwoch")
        #expect(Weekday.label(days: [2], every: 3) == "Alle 3 Wochen am Dienstag")
        #expect(Weekday.label(days: Array(1...7), every: 1) == "Jeden Tag")
        #expect(RecurrenceText.rhythm(freq: .daily, every: 3, days: [], monthRule: .day, start: start) == "Alle 3 Tage")
        #expect(RecurrenceText.rhythm(freq: .monthly, every: 1, days: [], monthRule: .nth, start: start) == "Jeden ersten Samstag im Monat")
        #expect(RecurrenceText.rhythm(freq: .monthly, every: 1, days: [], monthRule: .day, start: start) == "Jeden Monat am 7.")
        #expect(RecurrenceText.rhythm(freq: .yearly, every: 1, days: [], monthRule: .day, start: start) == "Jedes Jahr am 7. November")
        #expect(RecurrenceText.monthRuleLabel(.nth, start: start) == "Am ersten Samstag")
    }

    @Test func aktivitaetenSuche() {
        let list = [Activity(key: "fussball", label: "Fußball"), Activity(key: "tennis", label: "Tennis"),
                    Activity(key: "tischtennis", label: "Tischtennis")]
        #expect(EventFormModel.filter(list, "tennis").map(\.key) == ["tennis", "tischtennis"])
        #expect(EventFormModel.filter(list, "fuss").map(\.key) == ["fussball"], "fuss findet Fußball")
        #expect(EventFormModel.filter(list, "fuß").map(\.key) == ["fussball"])
        #expect(EventFormModel.filter(list, " ").count == 3)
    }

    @Test func beimBearbeitenKeinOrtUndKeinForce() throws {
        let draft = EventDraft(
            placeID: nil, activity: "Yoga", title: "Morgens", description: nil,
            startsAt: date("2026-11-13T07:00:00Z"), durationMin: 60,
            maxParticipants: 8, minParticipants: nil, force: nil)
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(draft)) as! [String: Any]
        #expect(json["place_id"] == nil)
        #expect(json["force"] == nil)
        #expect(json["max_participants"] as? Int == 8)
    }

    @Test func vorschlagFuerBeginn() {
        // 15:40 in Berlin wird 17:00
        #expect(EventFormModel.defaultStart(now: date("2026-11-12T14:40:00Z"), calendar: calendar)
                == date("2026-11-12T16:00:00Z"))
        // 19:40 wird nicht 21:00, sondern morgen 18:00
        #expect(EventFormModel.defaultStart(now: date("2026-11-12T18:40:00Z"), calendar: calendar)
                == date("2026-11-13T17:00:00Z"))
        // 2 Uhr nachts wird heute 18:00
        #expect(EventFormModel.defaultStart(now: date("2026-11-12T01:00:00Z"), calendar: calendar)
                == date("2026-11-12T17:00:00Z"))
    }

    @Test func dauerAlsText() {
        #expect(EventFormModel.durationLabel(45) == "45 Minuten")
        #expect(EventFormModel.durationLabel(60) == "1 Stunde")
        #expect(EventFormModel.durationLabel(120) == "2 Stunden")
        #expect(EventFormModel.durationLabel(90).hasPrefix("1"))
    }

    @Test func bearbeitenUebernimmtDenTermin() throws {
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(AnmeldenUndZusagenTests.eventJSON.utf8))
        let model = EventFormModel(mode: .edit(event))
        #expect(model.isEditing)
        #expect(model.title == "")
        #expect(model.limitMax)
        #expect(model.maxParticipants == 2)
        #expect(!model.limitMin)
        #expect(model.activity == "Fußball")
        #expect(model.draft().placeID == nil)
    }

    @Test func eigeneAktivitaet() {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Wiese"))
        model.activityChoice = EventFormModel.customTag
        model.customActivity = "  Bierpong "
        #expect(model.activity == "Bierpong")
        #expect(model.canSave)
    }

    @Test func fehlerAmFeldUndOben() {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Wiese"))
        model.error = "Der Zeitpunkt liegt in der Vergangenheit."
        model.errorField = "starts_at"
        #expect(model.error(for: "starts_at", "duration_min") == model.error)
        #expect(model.error(for: "activity") == nil)
        #expect(model.generalError == nil)
        model.errorField = "place_id"
        #expect(model.generalError == "Der Zeitpunkt liegt in der Vergangenheit.")
    }

    @Test func konfliktKommtAlsListe() async throws {
        let stub = StubServer()
        stub.respond("POST /api/v1/events", 409, #"""
        {"error":"Hier ist zu der Zeit schon etwas los.","conflicts":[{"id":"e9","title":"Fußball",
         "activity":"Fußball","activity_label":"Fußball","starts_at":"2026-11-13T17:00:00Z",
         "going":6,"max_participants":null,"status":"active"}]}
        """#)
        let api = APIClient(baseURL: stub.base, tokens: MemoryTokenStore("tok"), session: StubProtocol.session)
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"), client: api)
        model.activityChoice = "Fußball"
        let saved = await model.save()
        #expect(saved == nil)
        #expect(model.conflicts.map(\.id) == ["e9"])
        #expect(model.error == nil)
    }

    @Test func aktivitaetenMitVorschlag() async {
        let stub = StubServer()
        stub.respond("GET /api/v1/activities", 200, #"""
        {"suggested":[{"key":"fussball","label":"Fußball"}],
         "all":[{"key":"fussball","label":"Fußball"},{"key":"yoga","label":"Yoga"}]}
        """#)
        let api = APIClient(baseURL: stub.base, tokens: MemoryTokenStore(), session: StubProtocol.session)
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"), client: api)
        await model.loadActivities()
        #expect(model.activityChoice == "Fußball")
        #expect(model.others.map(\.label) == ["Yoga"])
    }

    @Test func treffpunktStattPlatz() throws {
        let meet = Meetpoint(label: "Bei Ana", lat: 51.1712, lon: 7.0123)
        let model = EventFormModel(mode: .createAt(meet))
        model.activityChoice = "Fußball"
        model.linkOnly = true
        #expect(model.placeName == "Bei Ana")
        #expect(model.placeID.isEmpty)
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(json["place_id"] == nil)
        #expect((json["meetpoint"] as? [String: Any])?["label"] as? String == "Bei Ana")
        #expect(json["visibility"] as? String == "link")
    }

    @Test func oeffentlichAmPlatz() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Bolz"))
        model.activityChoice = "Fußball"
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(json["meetpoint"] == nil)
        #expect(json["visibility"] as? String == "public")
        #expect(json["place_id"] as? String == "p1")
    }

    @Test func einladenUeberDieWebseite() throws {
        var event = try APIClient.decoder.decode(EventDetail.self, from: Data(AnmeldenUndZusagenTests.eventJSON.utf8))
        event.sharePath = "/e/abc123"
        event.visibility = "link"
        #expect(event.isLinkOnly)
        #expect(event.shareURL?.path == "/e/abc123")
        #expect(event.inviteText.hasPrefix("Kommst du mit? Kick"))
    }
}
