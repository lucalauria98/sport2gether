import SwiftUI

/// Was gemeldet wird. Melden geht auch ohne Anmeldung.
enum ReportTarget: Identifiable, Hashable {
    case event(id: String, title: String)
    case user(id: String, name: String)
    /// Nachricht im Gruppenchat (E21)
    case message(id: String, author: String)

    var id: String {
        switch self {
        case .event(let id, _): "event-\(id)"
        case .user(let id, _): "user-\(id)"
        case .message(let id, _): "message-\(id)"
        }
    }

    var type: String {
        switch self {
        case .event: "event"
        case .user: "user"
        case .message: "comment"
        }
    }

    var targetID: String {
        switch self {
        case .event(let id, _), .user(let id, _), .message(let id, _): id
        }
    }

    var heading: String {
        switch self {
        case .event(_, let title): "Termin „\(title)“ melden"
        case .user(_, let name): "\(name) melden"
        case .message(_, let author): "Nachricht von \(author) melden"
        }
    }
}

struct ReportBody: Encodable, Equatable {
    let targetType: String
    let targetID: String
    let reason: String

    enum CodingKeys: String, CodingKey {
        case targetType = "target_type"
        case targetID = "target_id"
        case reason
    }

    /// Grund und freiwilliger Text werden ein Satz fuer die Meldung.
    static func reason(_ choice: String, details: String) -> String {
        let extra = details.trimmingCharacters(in: .whitespacesAndNewlines)
        return extra.isEmpty ? choice : "\(choice): \(extra)"
    }
}

struct ReportView: View {
    static let reasons = [
        "Beleidigend oder anstößig",
        "Spam oder Werbung",
        "Gefährlich oder bedrohlich",
        "Falsche Angaben",
        "Etwas anderes",
    ]

    let target: ReportTarget
    var client: APIClient = .shared

    @Environment(\.dismiss) private var dismiss
    @State private var choice = Self.reasons[0]
    @State private var details = ""
    @State private var busy = false
    @State private var error: String?
    @State private var sent = false

    var body: some View {
        NavigationStack {
            Form {
                if sent {
                    Section {
                        Label("Danke, die Meldung ist angekommen.", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                            .accessibilityIdentifier("report.sent")
                        Text("Wir sehen uns das an. Wer gemeldet wurde, erfährt nicht, von wem.")
                            .foregroundStyle(.secondary)
                    }
                } else {
                    Section(target.heading) {
                        Picker("Grund", selection: $choice) {
                            ForEach(Self.reasons, id: \.self) { Text($0).tag($0) }
                        }
                        .pickerStyle(.inline)
                        .labelsHidden()
                    }
                    Section("Was genau? (freiwillig)") {
                        TextField("Beschreibung", text: $details, axis: .vertical)
                            .lineLimit(2...5)
                            .accessibilityIdentifier("report.details")
                    }
                    if let error {
                        Section { Text(error).foregroundStyle(.red) }
                    }
                }
            }
            .navigationTitle("Melden")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if sent {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Fertig") { dismiss() }
                    }
                } else {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Abbrechen") { dismiss() }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Senden") { Task { await send() } }
                            .disabled(busy)
                            .accessibilityIdentifier("report.send")
                    }
                }
            }
        }
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            let body = ReportBody(
                targetType: target.type, targetID: target.targetID,
                reason: ReportBody.reason(choice, details: details))
            let _: OKResponse = try await client.post("/api/v1/reports", body: body)
            sent = true
        } catch {
            self.error = error.localizedDescription
        }
    }
}
