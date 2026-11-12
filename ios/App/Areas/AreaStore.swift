import Foundation
import MapKit

/// Eine Gegend: Ort mit Umkreis, optional ein groesserer Umkreis fuer
/// Lieblingssportarten (KONZEPT.md E19). Der Punkt ist auf zwei
/// Nachkommastellen gerundet, etwa 1 km (L4).
struct Area: Codable, Identifiable, Equatable, Sendable {
    var id = UUID()
    var label: String
    var lat: Double
    var lon: Double
    var radiusKm: Int
    var favorites: [Activity] = []
    var favoritesRadiusKm: Int?

    static let radii = [1, 2, 5, 10, 20, 50]

    init(label: String, lat: Double, lon: Double, radiusKm: Int,
         favorites: [Activity] = [], favoritesRadiusKm: Int? = nil) {
        self.label = label
        self.lat = Self.round(lat)
        self.lon = Self.round(lon)
        self.radiusKm = radiusKm
        self.favorites = favorites
        self.favoritesRadiusKm = favoritesRadiusKm
    }

    static func round(_ x: Double) -> Double { (x * 100).rounded() / 100 }

    /// Wirkt nur, wenn es Sportarten gibt und der Umkreis groesser ist.
    var effectiveFavoritesRadius: Int? {
        guard !favorites.isEmpty, let r = favoritesRadiusKm, r > radiusKm else { return nil }
        return r
    }

    var maxRadiusKm: Int { max(radiusKm, effectiveFavoritesRadius ?? 0) }

    var center: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lon) }

    /// "5 km" oder "5 km, Fußball und Tennis bis 20 km"
    var summary: String {
        guard let far = effectiveFavoritesRadius else { return "\(radiusKm) km" }
        let names = favorites.map(\.label).formatted(.list(type: .and))
        return "\(radiusKm) km, \(names) bis \(far) km"
    }

    /// Kartenausschnitt, der den ganzen Umkreis zeigt. Hoechstens 0,9 Grad,
    /// sonst laedt die Karte keine Orte.
    var region: MKCoordinateRegion {
        let delta = min(Double(maxRadiusKm) * 2.4 / 111, 0.9)
        return MKCoordinateRegion(center: center, span: MKCoordinateSpan(latitudeDelta: delta, longitudeDelta: delta))
    }
}

/// Form fuer den Server (docs/api.md), Schluessel in snake_case.
struct AreaPayload: Encodable, Equatable {
    let label: String
    let lat: Double
    let lon: Double
    let radiusKm: Int
    let favorites: [String]
    let favoritesRadiusKm: Int?

    init(_ area: Area) {
        label = area.label
        lat = area.lat
        lon = area.lon
        radiusKm = area.radiusKm
        favoritesRadiusKm = area.effectiveFavoritesRadius
        favorites = favoritesRadiusKm == nil ? [] : area.favorites.map(\.key)
    }

    enum CodingKeys: String, CodingKey {
        case label, lat, lon, favorites
        case radiusKm = "radius_km"
        case favoritesRadiusKm = "favorites_radius_km"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(label, forKey: .label)
        try c.encode(lat, forKey: .lat)
        try c.encode(lon, forKey: .lon)
        try c.encode(radiusKm, forKey: .radiusKm)
        try c.encode(favorites, forKey: .favorites)
        try c.encode(favoritesRadiusKm, forKey: .favoritesRadiusKm)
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
