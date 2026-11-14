import Foundation
import MapKit

/// Eine Gegend: Ort mit Umkreis, fuer alle Sportarten oder nur fuer
/// ausgewaehlte (KONZEPT.md E19). Der Punkt ist auf zwei Nachkommastellen
/// gerundet, etwa 1 km (L4).
struct Area: Codable, Identifiable, Equatable, Sendable {
    var id = UUID()
    var label: String
    var lat: Double
    var lon: Double
    var radiusKm: Int
    /// Ausgewaehlte Aktivitaeten
    var sports: [Activity] = []
    /// Ausgewaehlte Kategorien (E23). Beides leer heisst: alles.
    var categories: [ActivityCategory] = []

    static let radii = [1, 2, 5, 10, 20, 50]

    init(label: String, lat: Double, lon: Double, radiusKm: Int,
         sports: [Activity] = [], categories: [ActivityCategory] = []) {
        self.label = label
        self.lat = Self.round(lat)
        self.lon = Self.round(lon)
        self.radiusKm = radiusKm
        self.sports = sports
        self.categories = categories
    }

    enum CodingKeys: String, CodingKey {
        case id, label, lat, lon, radiusKm, sports, categories
    }

    /// Aeltere gespeicherte Gegenden haben noch keine Sportarten, die
    /// Lieblingssportarten von frueher fallen weg.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        label = try c.decode(String.self, forKey: .label)
        lat = try c.decode(Double.self, forKey: .lat)
        lon = try c.decode(Double.self, forKey: .lon)
        radiusKm = try c.decode(Int.self, forKey: .radiusKm)
        sports = try c.decodeIfPresent([Activity].self, forKey: .sports) ?? []
        categories = try c.decodeIfPresent([ActivityCategory].self, forKey: .categories) ?? []
    }

    static func round(_ x: Double) -> Double { (x * 100).rounded() / 100 }

    /// Nichts ausgewaehlt: alles, was in der Gegend los ist
    var everything: Bool { sports.isEmpty && categories.isEmpty }

    var center: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lon) }

    /// "5 km, alles" oder "5 km, Kaffee und Essen und Fußball"
    var summary: String {
        let chosen = categories.map(\.label) + sports.map(\.label)
        return "\(radiusKm) km, \(everything ? "alles" : chosen.formatted(.list(type: .and)))"
    }

    /// Kartenausschnitt, der den ganzen Umkreis zeigt. Hoechstens 0,9 Grad,
    /// sonst laedt die Karte keine Orte.
    var region: MKCoordinateRegion {
        let delta = min(Double(radiusKm) * 2.4 / 111, 0.9)
        return MKCoordinateRegion(center: center, span: MKCoordinateSpan(latitudeDelta: delta, longitudeDelta: delta))
    }
}

/// Form fuer den Server (docs/api.md), Schluessel in snake_case.
struct AreaPayload: Encodable, Equatable {
    let label: String
    let lat: Double
    let lon: Double
    let radiusKm: Int
    /// Beides leer: alles
    let sports: [String]
    let categories: [String]

    init(_ area: Area) {
        label = area.label
        lat = area.lat
        lon = area.lon
        radiusKm = area.radiusKm
        sports = area.sports.map(\.key)
        categories = area.categories.map(\.key)
    }

    enum CodingKeys: String, CodingKey {
        case label, lat, lon, sports, categories
        case radiusKm = "radius_km"
    }
}

struct AreasBody: Encodable {
    let areas: [AreaPayload]
}

/// Die Gegenden liegen auf dem iPhone. Wer angemeldet ist und Nachrichten
/// will, bekommt sie zusaetzlich auf dem Server gespeichert, damit neue
/// Termine dort eine Nachricht ausloesen.
@MainActor
@Observable
final class AreaStore {
    static let maxAreas = 5
    private static let areasKey = "areas.v1"
    private static let notifyKey = "areas.notify"

    private(set) var areas: [Area]
    var notify: Bool {
        didSet { defaults.set(notify, forKey: Self.notifyKey) }
    }
    /// Fehler beim Speichern auf dem Server, sonst nil
    private(set) var syncError: String?

    private let defaults: UserDefaults
    private let client: APIClient

    init(defaults: UserDefaults = .standard, client: APIClient = .shared) {
        self.defaults = defaults
        self.client = client
        if let data = defaults.data(forKey: Self.areasKey),
           let stored = try? JSONDecoder().decode([Area].self, from: data) {
            areas = stored
        } else {
            areas = []
        }
        notify = defaults.object(forKey: Self.notifyKey) as? Bool ?? true
    }

    var needsSetup: Bool { areas.isEmpty }
    var canAdd: Bool { areas.count < Self.maxAreas }

    func save(_ area: Area) {
        if let i = areas.firstIndex(where: { $0.id == area.id }) {
            areas[i] = area
        } else if canAdd {
            areas.append(area)
        }
        persist()
    }

    func remove(_ area: Area) {
        areas.removeAll { $0.id == area.id }
        persist()
    }

    func reset() {
        areas = []
        defaults.removeObject(forKey: Self.areasKey)
        defaults.removeObject(forKey: Self.notifyKey)
        notify = true
    }

    /// Stellt die Gegenden auf dem Server ein. Ohne Nachrichten eine leere
    /// Liste, dann liegt dort kein Ort mehr.
    func sync(signedIn: Bool) async {
        guard signedIn else { return }
        do {
            let body = AreasBody(areas: notify ? areas.map(AreaPayload.init) : [])
            let _: AreasResponse = try await client.put("/api/v1/me/areas", body: body)
            syncError = nil
        } catch APIError.unauthorized {
            syncError = nil
        } catch {
            syncError = error.localizedDescription
        }
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(areas) {
            defaults.set(data, forKey: Self.areasKey)
        }
    }
}

/// Antwort von PUT /api/v1/me/areas, nur zur Kontrolle
struct AreasResponse: Decodable {
    struct Stored: Decodable {
        let label: String
    }
    let areas: [Stored]
}
