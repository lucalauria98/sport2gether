import SwiftUI

/// Alle Gegenden, mit Hinzufuegen und dem Schalter fuer Nachrichten.
struct AreasView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var store

    var body: some View {
        @Bindable var store = store
        List {
            Section {
                ForEach(store.areas) { area in
                    NavigationLink {
                        AreaEditor(mode: .edit(area))
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(area.label).font(.headline)
                            Text(area.summary).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                }
                if store.canAdd {
                    NavigationLink {
                        AreaEditor(mode: .add)
                    } label: {
                        Label("Gegend hinzufügen", systemImage: "plus")
                    }
                    .accessibilityIdentifier("areas.add")
                }
            } footer: {
                Text("Zum Beispiel Zuhause und Arbeit. Die Startseite zeigt Termine aus allen Gegenden.")
            }

            Section {
                Toggle("Bei neuen Terminen benachrichtigen", isOn: $store.notify)
                    .accessibilityIdentifier("areas.notify")
                    .disabled(!session.isSignedIn)
                if let error = store.syncError {
                    Text(error).foregroundStyle(.red)
                }
            } footer: {
                Text(session.isSignedIn
                     ? "Legt jemand in deinen Gegenden einen Termin an, bekommst du eine Nachricht. Dafür speichern wir deine Gegenden gerundet auf dem Server."
                     : "Nach der Anmeldung bekommst du eine Nachricht, wenn jemand in deinen Gegenden einen Termin anlegt.")
            }
        }
        .navigationTitle("Deine Gegenden")
        .onChange(of: store.notify) { Task { await store.sync(signedIn: session.isSignedIn) } }
        .onChange(of: store.areas) { Task { await store.sync(signedIn: session.isSignedIn) } }
    }
}

/// Karte der eigenen Gegend, mit dem Umkreis als Kreis. Oeffnet sich ueber
/// den Kartenknopf der Startseite.
struct AreaMapView: View {
    /// Gegend, auf die die Karte startet
    var focus: Area?
    @Environment(AreaStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var path: [Route] = []

    var body: some View {
        NavigationStack(path: $path) {
            PlacesMap(
                initialRegion: (focus ?? store.areas.first)?.region ?? PlacesMap.start,
                areas: store.areas,
                onlyWithEvents: true
            ) { pin in
                path.append(.place(id: pin.id, name: pin.name))
            }
            .navigationTitle("Karte")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fertig") { dismiss() }
                        .accessibilityIdentifier("map.done")
                }
            }
            .appDestinations()
        }
    }
}
