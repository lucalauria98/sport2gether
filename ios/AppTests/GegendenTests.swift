import Foundation
import Testing
@testable import App

/// Gegenden und "In deiner Naehe" (KONZEPT.md E19).
@MainActor
@Suite(.serialized)
struct GegendenTests {
    let fussball = Activity(key: "fussball", label: "Fußball")
    let tennis = Activity(key: "tennis", label: "Tennis")

    func freshDefaults() -> UserDefaults {
        let name = "test-\(UUID().uuidString)"
        let d = UserDefaults(suiteName: name)!
        d.removePersistentDomain(forName: name)
        return d
    }

    @Test func punktWirdGerundet() {
        let area = Area(label: "Zuhause", lat: 51.16649, lon: 7.00751, radiusKm: 5)
        #expect(area.lat == 51.17)
        #expect(area.lon == 7.01)
    }

    @Test func zusammenfassung() {
        var area = Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5)
        #expect(area.summary == "5 km, alle Sportarten")
        area.sports = [fussball, tennis]
        #expect(area.summary.hasPrefix("5 km, Fußball"))
        #expect(area.summary.hasSuffix("Tennis"))
    }

    /// Gespeichert mit einer aelteren Version: Lieblingssportarten fallen weg
    @Test func alteGegendLaesstSichLesen() throws {
        let old = #"{"id":"6F9619FF-8B86-D011-B42D-00C04FC964FF","label":"Zuhause","lat":51.17,"lon":7.01,"radiusKm":5,"favorites":[{"key":"fussball","label":"Fußball"}],"favoritesRadiusKm":20}"#
        let area = try JSONDecoder().decode(Area.self, from: Data(old.utf8))
        #expect(area.radiusKm == 5)
        #expect(area.allSports)
    }

    @Test func kartenausschnittPasstZumUmkreis() {
        let small = Area(label: "a", lat: 51.17, lon: 7.01, radiusKm: 2)
        let huge = Area(label: "b", lat: 51.17, lon: 7.01, radiusKm: 50)
        #expect(small.region.span.latitudeDelta < 0.1)
        #expect(huge.region.span.latitudeDelta <= 0.9, "Sonst laedt die Karte keine Orte")
    }

    @Test func formFuerDenServer() throws {
        var area = Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5)
        let plain = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(AreaPayload(area))) as! [String: Any]
        #expect(plain["radius_km"] as? Int == 5)
        #expect((plain["sports"] as? [String])?.isEmpty == true, "Leer heisst alle Sportarten")
        #expect(plain["id"] == nil, "Die lokale Id geht nicht an den Server")

        area.sports = [fussball]
        let some = try JSONSerialization.jsonObject(with: APIClient.encoder.encode(AreaPayload(area))) as! [String: Any]
        #expect(some["sports"] as? [String] == ["fussball"])
    }

    @Test func gegendenBleibenAufDemGeraet() {
        let defaults = freshDefaults()
        let store = AreaStore(defaults: defaults)
        #expect(store.needsSetup)
        #expect(store.notify)
        store.save(Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5, sports: [fussball]))
        store.notify = false

        let again = AreaStore(defaults: defaults)
        #expect(again.areas.count == 1)
        #expect(again.areas.first?.sports == [fussball])
        #expect(!again.notify)

        var changed = again.areas[0]
        changed.radiusKm = 10
        again.save(changed)
        #expect(again.areas.count == 1)
        #expect(again.areas[0].radiusKm == 10)
        again.remove(changed)
        #expect(again.needsSetup)
    }

    @Test func hoechstensFuenfGegenden() {
        let store = AreaStore(defaults: freshDefaults())
        for i in 0..<7 { store.save(Area(label: "\(i)", lat: 51, lon: 7, radiusKm: 5)) }
        #expect(store.areas.count == AreaStore.maxAreas)
        #expect(!store.canAdd)
    }

    @Test func ohneNachrichtenGehtEineLeereListeAnDenServer() async throws {
        let stub = StubServer()
        stub.respond("PUT /api/v1/me/areas", 200, #"{"areas":[]}"#)
        let store = AreaStore(defaults: freshDefaults(), client: stub.client(token: "tok"))
        store.save(Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5))
        store.notify = false
        await store.sync(signedIn: true)
        let body = try #require(StubServer.body(of: stub.seen.last))
        let json = try JSONSerialization.jsonObject(with: body) as! [String: Any]
        #expect((json["areas"] as? [Any])?.isEmpty == true)

        store.notify = true
        await store.sync(signedIn: true)
        let body2 = try #require(StubServer.body(of: stub.seen.last))
        let json2 = try JSONSerialization.jsonObject(with: body2) as! [String: Any]
        #expect((json2["areas"] as? [Any])?.count == 1)
        #expect(store.syncError == nil)
    }

    @Test func abgemeldetGehtNichtsAnDenServer() async {
        let stub = StubServer()
        let store = AreaStore(defaults: freshDefaults(), client: stub.client())
        store.save(Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5))
        await store.sync(signedIn: false)
        #expect(stub.seen.isEmpty)
    }

    @Test func naeheMitEntfernung() async {
        let stub = StubServer()
        stub.respond("POST /api/v1/events/nearby", 200, #"""
        {"events":[{"id":"e1","title":"Kick","activity":"Fußball","activity_label":"Fußball",
          "starts_at":"2026-11-13T17:00:00Z","going":3,"max_participants":null,"status":"active",
          "place":{"id":"p","name":"Bolz"},"distance_m":1234,"my_status":"in","is_mine":false}]}
        """#)
        let model = NearbyModel(client: stub.client())
        await model.load(areas: [Area(label: "Zuhause", lat: 51.17, lon: 7.01, radiusKm: 5)])
        guard case .loaded(let days) = model.state else {
            Issue.record("nicht geladen")
            return
        }
        #expect(days.first?.events.first?.distanceM == 1234)
        #expect(EventBadge.badges(for: days[0].events[0]) == [.going])
    }

    @Test func entfernungAlsText() {
        #expect(Distance.text(meters: 40) == "100 m")
        #expect(Distance.text(meters: 850) == "800 m")
        #expect(Distance.text(meters: 2400).hasPrefix("2"))
        #expect(Distance.text(meters: 12_400) == "12 km")
    }

    @Test func ersatzFuerDieOrtssuche() async throws {
        let finder = FakePlaceFinder()
        let place = try await finder.search("42697")
        #expect(place.name == "Solingen-Ohligs")
        await #expect(throws: PlaceFinderError.self) { try await finder.search("00000") }
    }

    @Test func zuKurzeSucheFindetNichts() async {
        await #expect(throws: PlaceFinderError.self) { try await DevicePlaceFinder().search("1") }
    }
}
