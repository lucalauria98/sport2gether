import Foundation
import Testing
@testable import App

/// Freizeit statt nur Sport (KONZEPT E23) und Zielgruppe (E24).
@MainActor
struct KategorienUndZielgruppeTests {
    let essen = ActivityCategory(key: "essen", label: "Kaffee und Essen", emoji: "☕")

    // MARK: Kategorien

    @Test func aktivitaetenMitKategorien() throws {
        let json = #"""
        {"suggested":[],"all":[{"key":"fussball","label":"Fußball","category":"sport"},
                                {"key":"kaffee","label":"Kaffee","category":"essen"}],
         "categories":[{"key":"sport","label":"Sport","emoji":"⚽"},{"key":"essen","label":"Kaffee und Essen","emoji":"☕"}]}
        """#
        let response = try APIClient.decoder.decode(ActivitiesResponse.self, from: Data(json.utf8))
        #expect(response.categories?.map(\.key) == ["sport", "essen"])
        #expect(response.all.last?.category == "essen")
        #expect(response.categories?.last?.title == "☕ Kaffee und Essen")
    }

    /// Gespeicherte Gegenden kennen die Kategorie nicht, gleich ist trotzdem gleich
    @Test func aktivitaetGleichNachSchluessel() {
        let stored = Activity(key: "fussball", label: "Fußball")
        let fetched = Activity(key: "fussball", label: "Fußball", category: "sport")
        #expect(stored == fetched)
        #expect([stored].contains(fetched))
    }

    @Test func gegendMitKategorien() throws {
        var area = Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5)
        #expect(area.everything)
        #expect(area.summary == "5 km, alles")
        area.categories = [essen]
        area.sports = [Activity(key: "fussball", label: "Fußball")]
        #expect(!area.everything)
        #expect(area.summary.hasPrefix("5 km, Kaffee und Essen"))
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(AreaPayload(area))) as! [String: Any]
        #expect(json["categories"] as? [String] == ["essen"])
        #expect(json["sports"] as? [String] == ["fussball"])

        // Gespeichert mit einer aelteren Version: ohne Kategorien
        let old = #"{"label":"Zuhause","lat":51.17,"lon":7.01,"radiusKm":5,"sports":[]}"#
        #expect(try JSONDecoder().decode(Area.self, from: Data(old.utf8)).categories.isEmpty)
    }

    @Test func filterleisteAusDenTerminen() throws {
        let json = #"""
        {"events":[
          {"id":"e1","title":"Kick","activity_label":"Fußball","starts_at":"2026-11-14T17:00:00Z","going":2,
           "max_participants":null,"place":{"id":"p1","name":"Bolz"},"category":"sport","category_label":"Sport"},
          {"id":"e2","title":"Kaffee","activity_label":"Kaffee","starts_at":"2026-11-14T18:00:00Z","going":1,
           "max_participants":null,"place":{"id":"p2","name":"Café"},"category":"essen","category_label":"Kaffee und Essen",
           "audience":"Nur für Frauen"},
          {"id":"e3","title":"Kaffee","activity_label":"Kaffee","starts_at":"2026-11-16T09:00:00Z","going":1,
           "max_participants":null,"place":{"id":"p2","name":"Café"},"category":"essen","category_label":"Kaffee und Essen"}]}
        """#
        let list = try APIClient.decoder.decode(EventList.self, from: Data(json.utf8))
        #expect(list.events[1].audience == "Nur für Frauen")
        let days = EventDay.group(list.events)
        let chips = CategoryChip.from(days)
        #expect(chips.map(\.key) == ["sport", "essen"])
        #expect(chips.map(\.count) == [1, 2])
        let coffee = CategoryChip.filter(days, by: "essen")
        #expect(coffee.flatMap(\.events).map(\.id) == ["e2", "e3"])
        #expect(CategoryChip.filter(days, by: nil).count == days.count)
    }

    @Test func eigeneAktivitaetMitKategorie() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Wiese"))
        model.activityChoice = EventFormModel.customTag
        model.customActivity = "Bierpong"
        model.customCategory = "spiele"
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(json["category"] as? String == "spiele")

        model.activityChoice = "Fußball"
        let listed = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(listed["category"] == nil, "Aus der Liste leitet der Server die Kategorie ab")
    }

    // MARK: Zielgruppe

    @Test func zielgruppeImFormular() throws {
        let model = EventFormModel(mode: .create(placeID: "p1", placeName: "Café"))
        model.activityChoice = "Kaffee"
        #expect(model.audienceSummary == nil)
        let open = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(open["for_genders"] is NSNull, "Ohne Zielgruppe fuer alle")

        model.limitAudience = true
        model.genders = ["female", "diverse"]
        model.minAge = 25
        model.maxAge = 40
        #expect(model.audienceSummary == "Nur für Frauen und diverse Menschen, 25 bis 40 Jahre")
        let json = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(model.draft())) as! [String: Any]
        #expect(json["for_genders"] as? [String] == ["female", "diverse"])
        #expect(json["min_age"] as? Int == 25)
        #expect(json["max_age"] as? Int == 40)

        model.genders = ["female", "male", "diverse"]
        model.minAge = 30
        model.maxAge = nil
        #expect(model.audienceSummary == "Ab 30 Jahren", "Alle drei heisst: egal")
    }

    @Test func terminMitZielgruppe() throws {
        let json = AnmeldenUndZusagenTests.eventJSON.replacingOccurrences(
            of: #""status":"active""#,
            with: #""status":"active","category":"essen","category_label":"Kaffee und Essen","audience":{"genders":["female"],"min_age":25,"max_age":40,"label":"Nur für Frauen, 25 bis 40 Jahre"},"audience_problem":"Nur für Frauen, 25 bis 40 Jahre.""#)
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(json.utf8))
        #expect(event.audience?.label == "Nur für Frauen, 25 bis 40 Jahre")
        #expect(event.audience?.minAge == 25)
        #expect(event.audienceProblem == "Nur für Frauen, 25 bis 40 Jahre.")
        #expect(event.categoryLabel == "Kaffee und Essen")

        // Beim Bearbeiten steht die Zielgruppe wieder im Formular
        let model = EventFormModel(mode: .edit(event))
        #expect(model.limitAudience)
        #expect(model.genders == ["female"])
        #expect(model.maxAge == 40)
    }

    @Test func angabenZurPerson() throws {
        let me = try APIClient.decoder.decode(Me.self, from: Data(
            #"{"id":"u1","email":"a@b.de","display_name":"Ana","gender":"female","birth_year":1994}"#.utf8))
        #expect(me.gender == "female")
        #expect(me.birthYear == 1994)
        let plain = try APIClient.decoder.decode(Me.self, from: Data(#"{"id":"u1","email":"a@b.de","display_name":"Ana"}"#.utf8))
        #expect(plain.gender == nil)

        // Leeren schickt null, damit der Server die Angabe loescht
        let body = try JSONSerialization.jsonObject(with: JSONEncoder().encode(PersonFactsBody(gender: nil, birthYear: 1994))) as! [String: Any]
        #expect(body["gender"] is NSNull)
        #expect(body["birth_year"] as? Int == 1994)
    }
}
