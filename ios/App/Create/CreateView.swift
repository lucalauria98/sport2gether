import SwiftUI

/// Tab "Neu": Ort auf der Karte antippen, Formular ausfuellen, fertig.
struct CreateView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var picked: PlacePin?
    @State private var waitingForLogin: PlacePin?
    @State private var showLogin = false
    @State private var path: [Route] = []
    @State private var pendingEventID: String?

    var body: some View {
        NavigationStack(path: $path) {
            PlacesMap(initialRegion: areas.areas.first?.region ?? PlacesMap.start,
                      areas: areas.areas, onSelect: pick)
                .safeAreaInset(edge: .top) {
                    Label("Tippe auf den Ort, an dem ihr euch trefft.", systemImage: "hand.tap")
                        .font(.subheadline.weight(.medium))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(.regularMaterial, in: Capsule())
                        .padding(.top, 8)
                        .accessibilityIdentifier("create.hint")
                }
                .navigationTitle("Neuer Termin")
                .navigationBarTitleDisplayMode(.inline)
                .toolbarBackground(.visible, for: .navigationBar)
                .appDestinations()
        }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um einen Termin anzulegen.") {
            picked = waitingForLogin
            waitingForLogin = nil
        }
        .sheet(item: $picked, onDismiss: {
            if let id = pendingEventID {
                pendingEventID = nil
                path.append(.event(id))
            }
        }) { pin in
            EventFormView(
                mode: .create(placeID: pin.id, placeName: pin.name),
                onOpenEvent: { pendingEventID = $0 },
                onSaved: { saved in
                    pendingEventID = saved.id
                    session.didChange()
                }
            )
        }
    }

    private func pick(_ pin: PlacePin) {
        if session.isSignedIn {
            picked = pin
        } else {
            waitingForLogin = pin
            showLogin = true
        }
    }
}
