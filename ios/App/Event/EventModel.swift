import Foundation

struct EventPlace: Decodable, Equatable, Sendable {
    let id: String
    let name: String
    let lat: Double
    let lon: Double
}

/// GET /api/v1/events/:id
struct EventDetail: Decodable, Equatable, Sendable {
    let id: String
    let title: String
    let activityLabel: String
    let startsAt: Date
    let durationMin: Int
    let description: String?
    let place: EventPlace
    let going: Int
    let maxParticipants: Int?
    let minParticipants: Int?
    let waiting: Int
    let status: String
    let cancelReason: String?

    var isCancelled: Bool { status == "cancelled" }
    var endsAt: Date { startsAt.addingTimeInterval(TimeInterval(durationMin * 60)) }

    enum CodingKeys: String, CodingKey {
        case id, title, description, place, going, waiting, status
        case activityLabel = "activity_label"
        case startsAt = "starts_at"
        case durationMin = "duration_min"
        case maxParticipants = "max_participants"
        case minParticipants = "min_participants"
        case cancelReason = "cancel_reason"
    }
}

@MainActor
@Observable
final class EventModel {
    var state: LoadState<EventDetail> = .loading
    private let client: APIClient
    private let id: String

    init(id: String, client: APIClient = .shared) {
        self.id = id
        self.client = client
    }

    func load() async {
        state = .loading
        do {
            state = .loaded(try await client.get("/api/v1/events/\(id)"))
        } catch {
            state = .from(error)
        }
    }
}
