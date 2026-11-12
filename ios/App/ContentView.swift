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
        // Nach der Anmeldung die Gegenden fuer Nachrichten hinterlegen
        .onChange(of: session.isSignedIn) { _, signedIn in
            if signedIn { Task { await areas.sync(signedIn: true) } }
        }
    }
}

#Preview {
    ContentView()
        .environment(Session())
        .environment(AreaStore())
}
