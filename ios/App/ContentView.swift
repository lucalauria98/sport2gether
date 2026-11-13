import SwiftUI

/// Die Tabs unten in der App.
enum AppTab: Hashable {
    case nearby, mine, create, profile
}

/// Rahmen der App. Beim ersten Start wird die Gegend festgelegt, danach
/// gibt es die Tab-Leiste.
struct ContentView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var tab: AppTab = .nearby
    @State private var unread = UnreadChats()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if areas.needsSetup {
                NavigationStack {
                    AreaEditor(mode: .firstStart)
                }
            } else {
                TabView(selection: $tab) {
                    NearbyView(createEvent: { tab = .create })
                        .tabItem { Label("In der Nähe", systemImage: "location.circle") }
                        .tag(AppTab.nearby)

                    MyEventsView()
                        .tabItem { Label("Meine Termine", systemImage: "calendar") }
                        .badge(unread.count)
                        .tag(AppTab.mine)

                    CreateView()
                        .tabItem { Label("Neu", systemImage: "plus.circle.fill") }
                        .tag(AppTab.create)

                    ProfileView()
                        .tabItem { Label("Profil", systemImage: "person.crop.circle") }
                        .tag(AppTab.profile)
                }
            }
        }
        .tint(.orange)
        // Neue Nachrichten im Gruppenchat als Zahl am Tab. Ohne Push (kommt
        // mit dem Apple-Konto) fragt die App jede Minute nach, solange sie offen ist.
        .task(id: UnreadChats.Trigger(changes: session.changes, active: scenePhase == .active)) {
            guard scenePhase == .active else { return }
            while !Task.isCancelled {
                await unread.refresh(signedIn: session.isSignedIn)
                try? await Task.sleep(for: .seconds(60))
            }
        }
        // Nach der Anmeldung die Gegenden fuer Nachrichten hinterlegen
        .onChange(of: session.isSignedIn) { _, signedIn in
            if signedIn { Task { await areas.sync(signedIn: true) } }
        }
    }
}

/// Zahl neuer Nachrichten in allen eigenen Gruppenchats (E21).
@MainActor
@Observable
final class UnreadChats {
    struct Trigger: Hashable {
        let changes: Int
        let active: Bool
    }

    var count = 0
    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
    }

    func refresh(signedIn: Bool) async {
        guard signedIn else {
            count = 0
            return
        }
        if let list: EventList = try? await client.get("/api/v1/me/events") {
            count = list.events.reduce(0) { $0 + $1.chatUnread }
        }
    }
}

#Preview {
    ContentView()
        .environment(Session())
        .environment(AreaStore())
}
