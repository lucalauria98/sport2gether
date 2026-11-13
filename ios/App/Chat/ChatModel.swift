import Foundation

/// Eine Nachricht im Gruppenchat (GET /api/v1/events/:id/chat).
struct ChatMessage: Decodable, Identifiable, Equatable, Sendable {
    struct Author: Decodable, Equatable, Sendable {
        let id: String
        let name: String
    }

    let id: String
    /// Leer, wenn das Konto geloescht wurde
    let author: Author?
    let body: String
    let createdAt: Date
    let mine: Bool
    let canDelete: Bool

    var authorName: String { author?.name ?? "Gelöschtes Konto" }

    enum CodingKeys: String, CodingKey {
        case id, author, body, mine
        case createdAt = "created_at"
        case canDelete = "can_delete"
    }
}

/// Der Chat eines Termins, bei Serien der ganzen Serie (E21).
struct ChatThread: Decodable, Equatable, Sendable {
    /// Gehoert man zur Gruppe? Sonst sind die Nachrichten leer.
    let member: Bool
    let series: Bool
    let count: Int
    let messages: [ChatMessage]
}

private struct NewMessage: Encodable {
    let body: String
}

@MainActor
@Observable
final class ChatModel {
    var thread: ChatThread?
    var draft = ""
    var sending = false
    /// Fehler beim Laden oder Senden. Der Chat bleibt sichtbar.
    var error: String?
    var gone = false

    let eventID: String
    private let client: APIClient

    /// So oft fragt die App nach neuen Nachrichten, solange der Chat offen ist.
    static let pollInterval: Duration = .seconds(4)

    init(eventID: String, client: APIClient = .shared) {
        self.eventID = eventID
        self.client = client
    }

    var messages: [ChatMessage] { thread?.messages ?? [] }

    var canSend: Bool {
        !sending && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var path: String { "/api/v1/events/\(eventID)/chat" }

    /// Laedt den Chat. Was schon da ist, bleibt bei einem Fehler stehen.
    func load() async {
        do {
            thread = try await client.get(path)
            if error != nil && !sending { error = nil }
        } catch {
            if case APIError.server(404, _, _) = error { gone = true }
            if thread == nil { self.error = error.localizedDescription }
        }
    }

    /// Fragt nach, bis die Ansicht verschwindet. Kein Echtzeitdienst (E11).
    func poll() async {
        while !Task.isCancelled {
            await load()
            try? await Task.sleep(for: Self.pollInterval)
        }
    }

    func send() async -> Bool {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !sending else { return false }
        sending = true
        defer { sending = false }
        do {
            let message: ChatMessage = try await client.post(path, body: NewMessage(body: text))
            draft = ""
            error = nil
            if let thread, !thread.messages.contains(where: { $0.id == message.id }) {
                self.thread = ChatThread(member: true, series: thread.series, count: thread.count + 1,
                                         messages: thread.messages + [message])
            }
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }

    func delete(_ message: ChatMessage) async {
        do {
            let _: OKResponse = try await client.delete("/api/v1/chat/\(message.id)")
            if let thread {
                self.thread = ChatThread(member: thread.member, series: thread.series, count: thread.count - 1,
                                         messages: thread.messages.filter { $0.id != message.id })
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}
