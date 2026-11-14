import Foundation
import MapKit

/// Ein Ort auf der Karte (GET /api/v1/places).
struct PlacePin: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let lat: Double
    let lon: Double
    let features: [String]
    let upcoming: Int

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: lat, longitude: lon)
    }

    var hasEvents: Bool { upcoming > 0 }
}

struct PlacesResponse: Decodable, Sendable {
    let places: [PlacePin]
    let truncated: Bool
}

/// Was die Karte gerade zeigt.
enum MapState: Equatable {
    case loading
    case ready
    case tooBig
    case failed(String)
}

/// Pfad fuer die Ortsabfrage. Getrennt, damit man ihn testen kann.
enum PlacesQuery {
    static func path(west: Double, south: Double, east: Double, north: Double,
                     eventsOnly: Bool = false) -> String {
        let box = [west, south, east, north].map { String(format: "%.5f", $0) }.joined(separator: ",")
        return "/api/v1/places?bbox=\(box)" + (eventsOnly ? "&events=1" : "")
    }
}

@MainActor
@Observable
final class MapModel {
    var pins: [PlacePin] = []
    var state: MapState = .loading
    var truncated = false

    private var loadTask: Task<Void, Never>?
    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
    }

    /// Laedt die Orte fuer den sichtbaren Ausschnitt. Ein neuer Aufruf
    /// bricht den vorherigen ab.
    /// Nur Orte mit Terminen, jeder Zugang (Karte der Startseite)
    var eventsOnly = false

    func load(region: MKCoordinateRegion) {
        loadTask?.cancel()
        let half = region.span
        let path = PlacesQuery.path(
            west: region.center.longitude - half.longitudeDelta / 2,
            south: region.center.latitude - half.latitudeDelta / 2,
            east: region.center.longitude + half.longitudeDelta / 2,
            north: region.center.latitude + half.latitudeDelta / 2,
            eventsOnly: eventsOnly
        )
        // Der Server begrenzt die Groesse (1 Grad). Wir fragen gar nicht erst.
        if half.latitudeDelta > 1 || half.longitudeDelta > 1 {
            pins = []
            state = .tooBig
            return
        }
        state = .loading
        loadTask = Task {
            do {
                let response: PlacesResponse = try await client.get(path)
                if Task.isCancelled { return }
                pins = response.places
                truncated = response.truncated
                state = .ready
            } catch {
                if Task.isCancelled { return }
                if case APIError.server(400, _, _) = error {
                    pins = []
                    state = .tooBig
                } else {
                    state = .failed(error.localizedDescription)
                }
            }
        }
    }
}
