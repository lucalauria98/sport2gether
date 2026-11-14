import Foundation
import Testing
@testable import App

struct ScheibeEinsTests {
    @Test func ortsabfrageHatBboxInDerReihenfolgeWestSuedOstNord() {
        let path = PlacesQuery.path(west: 6.9, south: 51.1, east: 7.1, north: 51.2)
        #expect(path == "/api/v1/places?bbox=6.90000,51.10000,7.10000,51.20000")
        #expect(PlacesQuery.path(west: 6.9, south: 51.1, east: 7.1, north: 51.2, eventsOnly: true)
                .hasSuffix("&events=1"))
    }

    @Test func ortsdetailWirdGelesen() throws {
        let json = #"""
        {"id":"p1","name":"Bolz","lat":51.1,"lon":7.0,"street":null,"description":null,
         "features":[{"key":"fussball","label":"Fußball"}],
         "access":{"key":"public","label":"Öffentlich"},"is_paid":false,
         "events":[{"id":"e1","title":"Kick","activity":"Fußball","activity_label":"Fußball",
                    "starts_at":"2026-09-12T16:30:00Z","going":3,"max_participants":null,
                    "status":"cancelled"}]}
        """#
        let place = try APIClient.decoder.decode(PlaceDetail.self, from: Data(json.utf8))
        #expect(place.events.first?.isCancelled == true)
        #expect(place.features.first?.label == "Fußball")
    }

    @Test func terminWirdGelesen() throws {
        let json = #"""
        {"id":"e1","title":"Kick","custom_title":"Kick","activity":"Fußball","activity_label":"Fußball",
         "starts_at":"2026-09-12T16:30:00Z","duration_min":90,"description":null,
         "place":{"id":"p1","name":"Bolz","lat":51.1,"lon":7.0},"creator":{"name":"Mira"},
         "going":3,"max_participants":10,"min_participants":4,"waiting":1,
         "status":"active","cancel_reason":null,"ended":false,"signed_in":false,
         "my_status":null,"can_edit":false,"participants":[]}
        """#
        let event = try APIClient.decoder.decode(EventDetail.self, from: Data(json.utf8))
        #expect(event.durationMin == 90)
        #expect(event.endsAt.timeIntervalSince(event.startsAt) == 5400)
    }

    @Test func teilnehmerText() {
        #expect(Participation.text(going: 3, max: 10) == "3 von 10 dabei")
        #expect(Participation.text(going: 3, max: nil) == "3 dabei")
    }

    @Test func nichtGefundenIstNichtMehrVerfuegbar() {
        let state = LoadState<Int>.from(APIError.server(status: 404, message: "weg"))
        if case .gone = state {} else { Issue.record("erwartet .gone") }
    }
}
