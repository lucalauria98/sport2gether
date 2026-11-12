import SwiftUI

/// Platzhalter, bis Anmeldung und Karte stehen. Zeigt, mit welchem Server die
/// App spricht und ob er erreichbar ist.
struct ContentView: View {
    @State private var status: ServerStatus = .checking

    var body: some View {
        VStack(spacing: 16) {
            Text(AppConfig.displayName)
                .font(.largeTitle.bold())
            Text("Es ist immer Platz für einen mehr.")
                .foregroundStyle(.secondary)

            Label(status.text, systemImage: status.symbol)
                .padding(.top, 24)
            Text(AppConfig.apiBaseURL.absoluteString)
                .font(.footnote.monospaced())
                .foregroundStyle(.secondary)
        }
        .padding()
        .task { status = await ServerStatus.check() }
    }
}

enum ServerStatus {
    case checking, ok, unreachable

    var text: String {
        switch self {
        case .checking: "Server wird geprüft …"
        case .ok: "Server erreichbar"
        case .unreachable: "Server nicht erreichbar"
        }
    }

    var symbol: String {
        switch self {
        case .checking: "hourglass"
        case .ok: "checkmark.circle"
        case .unreachable: "exclamationmark.triangle"
        }
    }

    /// Fragt /api/health ab, die Gesundheitspruefung des Servers.
    static func check() async -> ServerStatus {
        struct Health: Decodable { let status: String }
        do {
            let health: Health = try await APIClient.shared.get("/api/health")
            return health.status == "ok" ? .ok : .unreachable
        } catch {
            return .unreachable
        }
    }
}

#Preview {
    ContentView()
}
