import Foundation

struct NamedKey: Decodable, Equatable, Sendable {
    let key: String
    let label: String
}

/// Termin in der Liste eines Ortes (GET /api/v1/places/:id).
struct EventSummary: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let activityLabel: String
    let startsAt: Date
    let going: Int
    let maxParticipants: Int?
    let status: String

    var isCancelled: Bool { status == "cancelled" }

    enum CodingKeys: String, CodingKey {
        case id, title, going, status
        case activityLabel = "activity_label"
        case startsAt = "starts_at"
        case maxParticipants = "max_participants"
    }
}

struct PlaceDetail: Decodable, Equatable, Sendable {
    let id: String
    let name: String
    let lat: Double
    let lon: Double
    let street: String?
    let description: String?
    let features: [NamedKey]
    let access: NamedKey
    let isPaid: Bool
    /// Frei gewaehlter Treffpunkt (E20), dafuer gibt es keinen Aushang
    var meetpoint: Bool? = nil
    let events: [EventSummary]

    enum CodingKeys: String, CodingKey {
        case id, name, lat, lon, street, description, features, access, events, meetpoint
        case isPaid = "is_paid"
    }
}

/// Zustand einer Seite, die einen Eintrag vom Server laedt.
enum LoadState<Value> {
    case loading
    case loaded(Value)
    case gone
    case failed(String)
}

extension LoadState {
    /// 404 heisst: gibt es nicht mehr. Alles andere ist ein Fehler mit Text.
    static func from(_ error: Error) -> LoadState {
        if case APIError.server(404, _, _) = error { return .gone }
        return .failed(error.localizedDescription)
    }
}

@MainActor
@Observable
final class PlaceModel {
    var state: LoadState<PlaceDetail> = .loading
    private let client: APIClient
    private let id: String

    init(id: String, client: APIClient = .shared) {
        self.id = id
        self.client = client
    }

    var place: PlaceDetail? {
        if case .loaded(let place) = state { return place }
        return nil
    }

    /// Laedt neu. Ist schon etwas da, bleibt es stehen, bis die Antwort kommt.
    func load() async {
        if place == nil { state = .loading }
        do {
            state = .loaded(try await client.get("/api/v1/places/\(id)"))
        } catch {
            if place == nil { state = .from(error) }
        }
    }
}
