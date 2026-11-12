import SwiftUI

/// Tab "Neu": Ort suchen oder auf der Karte antippen, Formular ausfuellen.
struct CreateView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var picked: PlacePin?
    @State private var waitingForLogin: PlacePin?
    @State private var showLogin = false
    @State private var path: [Route] = []
    @State private var pendingEventID: String?
    @State private var search = PlaceSearchModel()

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if search.isActive {
                    PlaceSearchResults(model: search, pick: pick)
                } else {
                    PlacesMap(initialRegion: areas.areas.first?.region ?? PlacesMap.start,
                              areas: areas.areas, onSelect: pick)
                        .safeAreaInset(edge: .top) {
                            Label("Ort suchen oder auf der Karte antippen", systemImage: "hand.tap")
                                .font(.subheadline.weight(.medium))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                                .background(.regularMaterial, in: Capsule())
                                .padding(.top, 8)
                                .accessibilityIdentifier("create.hint")
                        }
                }
            }
            .navigationTitle("Neuer Termin")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.visible, for: .navigationBar)
            .searchable(text: $search.text, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: "Platz oder Straße suchen")
            .task(id: search.text) { await search.run(near: areas.areas.first) }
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

/// Treffer der Ortssuche (GET /api/v1/places/search).
struct PlaceHit: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let street: String?
    let lat: Double
    let lon: Double
    let summary: String
    let access: NamedKey
    let distanceM: Int?

    enum CodingKeys: String, CodingKey {
        case id, name, street, lat, lon, summary, access
        case distanceM = "distance_m"
    }

    var pin: PlacePin {
        PlacePin(id: id, name: name, lat: lat, lon: lon, features: [], upcoming: 0)
    }
}

struct PlaceHits: Decodable, Sendable {
    let places: [PlaceHit]
}

@MainActor
@Observable
final class PlaceSearchModel {
    var text = ""
    var hits: [PlaceHit] = []
    var searching = false
    var error: String?
    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
    }

    var isActive: Bool { text.trimmingCharacters(in: .whitespaces).count >= 2 }

    /// Sucht kurz nach der letzten Eingabe, nahe Orte zuerst.
    func run(near area: Area?) async {
        let q = text.trimmingCharacters(in: .whitespaces)
        guard q.count >= 2 else {
            hits = []
            return
        }
        try? await Task.sleep(for: .milliseconds(250))
        if Task.isCancelled { return }
        searching = true
        defer { searching = false }
        var path = "/api/v1/places/search?q=\(q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed.subtracting(["&", "+", "="])) ?? "")"
        if let area { path += "&lat=\(area.lat)&lon=\(area.lon)" }
        do {
            let result: PlaceHits = try await client.get(path)
            if Task.isCancelled { return }
            hits = result.places
            error = nil
        } catch {
            if Task.isCancelled { return }
            self.error = error.localizedDescription
        }
    }
}

private struct PlaceSearchResults: View {
    let model: PlaceSearchModel
    let pick: (PlacePin) -> Void
    @Environment(\.dismissSearch) private var dismissSearch

    var body: some View {
        List {
            if let error = model.error {
                Text(error).foregroundStyle(.red)
            } else if model.hits.isEmpty && !model.searching {
                ContentUnavailableView.search(text: model.text)
            }
            ForEach(model.hits) { hit in
                Button {
                    // Erst die Suche schliessen, sonst kann kein Blatt aufgehen
                    let pin = hit.pin
                    dismissSearch()
                    Task {
                        try? await Task.sleep(for: .milliseconds(350))
                        pick(pin)
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(hit.name).font(.headline)
                        Text([hit.street, hit.summary.isEmpty ? nil : hit.summary]
                                .compactMap { $0 }.joined(separator: " · "))
                            .font(.subheadline).foregroundStyle(.secondary)
                        HStack(spacing: 6) {
                            if let d = hit.distanceM { Text(Distance.text(meters: d)) }
                            if hit.access.key != "public" { Text(hit.access.label) }
                        }
                        .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .tint(.primary)
                .accessibilityIdentifier("search.hit")
            }
        }
        .overlay { if model.searching && model.hits.isEmpty { ProgressView() } }
    }
}
