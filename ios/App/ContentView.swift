import SwiftUI

/// Die Tabs unten in der App.
enum AppTab: Hashable {
    case map, events, create, profile
}

/// Rahmen der App: Tab-Leiste unten wie bei Instagram.
struct ContentView: View {
    @State private var tab: AppTab = .map

    var body: some View {
        TabView(selection: $tab) {
            PlacesMapView()
                .tabItem { Label("Karte", systemImage: "map") }
                .tag(AppTab.map)

            EventsListView()
                .tabItem { Label("Termine", systemImage: "calendar") }
                .tag(AppTab.events)

            CreateView()
                .tabItem { Label("Neu", systemImage: "plus.circle.fill") }
                .tag(AppTab.create)

            ProfileView()
                .tabItem { Label("Profil", systemImage: "person.crop.circle") }
                .tag(AppTab.profile)
        }
        .tint(.orange)
    }
}

#Preview {
    ContentView()
        .environment(Session())
}
