import MapKit
import SwiftUI

/// Was angelegt wird: an einem Sportplatz oder an einem freien Treffpunkt.
enum Creation: Identifiable, Hashable {
    case place(PlacePin)
    case meetpoint(Meetpoint)

    var id: String {
        switch self {
        case .place(let pin): "place-\(pin.id)"
        case .meetpoint(let m): "meet-\(m.lat),\(m.lon),\(m.label)"
        }
    }

    var mode: EventFormModel.Mode {
        switch self {
        case .place(let pin): .create(placeID: pin.id, placeName: pin.name)
        case .meetpoint(let m): .createAt(m)
        }
    }
}

extension PlacePin: Hashable {
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// Tab "Neu": Platz suchen oder antippen, oder irgendwo auf die Karte tippen
/// und einen Treffpunkt benennen (E20). Dann das Formular.
struct CreateView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @AppStorage("create.showPlaces") private var showPlaces = true
    @State private var creating: Creation?
    @State private var meetpointAt: FoundPlace?
    @State private var afterLogin: (() -> Void)?
    @State private var showLogin = false
    @State private var path: [Route] = []
    @State private var pendingEventID: String?
    @State private var pendingCreation: Creation?
    @State private var search = PlaceSearchModel()

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if search.isActive {
                    PlaceSearchResults(model: search, pick: { pick(.place($0)) }, meet: meetHere)
                } else {
                    PlacesMap(initialRegion: areas.areas.first?.region ?? PlacesMap.start,
                              areas: areas.areas, showPins: showPlaces,
                              marker: meetpointAt.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lon) },
                              onTapMap: { meetHere(FoundPlace(name: "", lat: $0.latitude, lon: $0.longitude)) },
                              onSelect: { pick(.place($0)) })
                        .safeAreaInset(edge: .top) {
                            Text(showPlaces
                                 ? "Sportplatz antippen, suchen oder irgendwo auf die Karte tippen"
                                 : "Tippe auf die Karte, wo ihr euch trefft, oder such eine Adresse")
                                .font(.subheadline.weight(.medium))
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                                .background(.regularMaterial, in: Capsule())
                                .padding(.top, 8)
                                .padding(.horizontal)
                                .accessibilityIdentifier("create.hint")
                        }
                }
            }
            .navigationTitle("Neuer Termin")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showPlaces.toggle()
                    } label: {
                        Label(showPlaces ? "Sportplätze ausblenden" : "Sportplätze zeigen",
                              systemImage: showPlaces ? "sportscourt.fill" : "sportscourt")
                    }
                    .accessibilityIdentifier("create.togglePlaces")
                }
            }
            .searchable(text: $search.text, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: "Platz, Straße oder Adresse")
            .task(id: search.text) { await search.run(near: areas.areas.first) }
            .appDestinations()
        }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um einen Termin anzulegen.") {
            afterLogin?()
            afterLogin = nil
        }
        // Erst den Treffpunkt benennen
        .sheet(item: $meetpointAt, onDismiss: {
            if let next = pendingCreation {
                pendingCreation = nil
                creating = next
            }
        }) { found in
            MeetpointSheet(found: found) { meetpoint in
                pendingCreation = .meetpoint(meetpoint)
            }
            .presentationDetents([.medium, .large])
        }
        .sheet(item: $creating, onDismiss: {
            if let id = pendingEventID {
                pendingEventID = nil
                path.append(.event(id))
            }
        }) { creation in
            EventFormView(
                mode: creation.mode,
                onOpenEvent: { pendingEventID = $0 },
                onSaved: { saved in
                    pendingEventID = saved.id
                    session.didChange()
                }
            )
        }
    }

    private func pick(_ creation: Creation) {
        requireLogin { creating = creation }
    }

    private func meetHere(_ place: FoundPlace) {
        requireLogin { meetpointAt = place }
    }

    private func requireLogin(_ action: @escaping () -> Void) {
        if session.isSignedIn {
            action()
        } else {
            afterLogin = action
            showLogin = true
        }
    }
}

extension FoundPlace: Identifiable {
    var id: String { "\(lat),\(lon),\(name)" }
}

/// Treffpunkt benennen: Karte mit Markierung, Name vorbelegt mit der Adresse.
struct MeetpointSheet: View {
    let found: FoundPlace
    var finder: any PlaceFinder = PlaceFinders.current
    let confirm: (Meetpoint) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var label = ""
    @State private var position: MapCameraPosition = .automatic

    private var center: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: found.lat, longitude: found.lon)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Map(position: $position, interactionModes: []) {
                        Marker("Treffpunkt", systemImage: "mappin", coordinate: center).tint(.orange)
                    }
                    .frame(height: 160)
                    .listRowInsets(EdgeInsets())
                }
                Section {
                    TextField("Wiese am Weiher, Bei Luca …", text: $label)
                        .submitLabel(.next)
                        .onSubmit(next)
                        .accessibilityIdentifier("meetpoint.label")
                } header: {
                    Text("Wie heißt der Treffpunkt?")
                } footer: {
                    Text("So steht er beim Termin. Ist es eine Wohnung, leg den Termin am besten „Nur mit Einladungslink“ an.")
                }
            }
            .navigationTitle("Treffpunkt")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Weiter", action: next)
                        .disabled(label.trimmingCharacters(in: .whitespaces).count < 2)
                        .accessibilityIdentifier("meetpoint.next")
                }
            }
            .onAppear {
                position = .region(MKCoordinateRegion(
                    center: center, span: MKCoordinateSpan(latitudeDelta: 0.004, longitudeDelta: 0.004)))
            }
            .task {
                if !found.name.isEmpty {
                    label = found.name
                } else if let name = await finder.addressName(lat: found.lat, lon: found.lon), label.isEmpty {
                    label = name
                }
            }
        }
    }

    private func next() {
        let trimmed = label.trimmingCharacters(in: .whitespaces)
        guard trimmed.count >= 2 else { return }
        confirm(Meetpoint(label: trimmed, lat: found.lat, lon: found.lon))
        dismiss()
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
    /// Adressen als moeglicher Treffpunkt
    var addresses: [FoundPlace] = []
    var searching = false
    var error: String?
    private let client: APIClient
    private let finder: any PlaceFinder

    init(client: APIClient = .shared, finder: any PlaceFinder = PlaceFinders.current) {
        self.client = client
        self.finder = finder
    }

    var isActive: Bool { text.trimmingCharacters(in: .whitespaces).count >= 2 }

    /// Sucht kurz nach der letzten Eingabe: Sportplaetze vom Server, nahe
    /// zuerst, und Adressen ueber Apple.
    func run(near area: Area?) async {
        let q = text.trimmingCharacters(in: .whitespaces)
        guard q.count >= 2 else {
            hits = []
            addresses = []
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
        let found = await finder.addresses(q, nearLat: area?.lat ?? PlacesMap.start.center.latitude,
                                           nearLon: area?.lon ?? PlacesMap.start.center.longitude)
        if !Task.isCancelled { addresses = found }
    }
}

private struct PlaceSearchResults: View {
    let model: PlaceSearchModel
    let pick: (PlacePin) -> Void
    let meet: (FoundPlace) -> Void
    @Environment(\.dismissSearch) private var dismissSearch

    var body: some View {
        List {
            if let error = model.error {
                Text(error).foregroundStyle(.red)
            } else if model.hits.isEmpty && model.addresses.isEmpty && !model.searching {
                ContentUnavailableView.search(text: model.text)
            }
            if !model.hits.isEmpty {
                Section("Sportplätze") {
                    ForEach(model.hits) { hit in
                        Button {
                            close { pick(hit.pin) }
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
            }
            if !model.addresses.isEmpty {
                Section {
                    ForEach(model.addresses) { address in
                        Button {
                            close { meet(address) }
                        } label: {
                            Label(address.name, systemImage: "mappin.and.ellipse")
                        }
                        .tint(.primary)
                        .accessibilityIdentifier("search.address")
                    }
                } header: {
                    Text("Adresse als Treffpunkt")
                } footer: {
                    Text("Für Treffen abseits der Sportplätze, auf einer Wiese oder bei jemandem zu Hause.")
                }
            }
        }
        .overlay { if model.searching && model.hits.isEmpty { ProgressView() } }
    }

    /// Erst die Suche schliessen, sonst kann kein Blatt aufgehen
    private func close(then action: @escaping () -> Void) {
        dismissSearch()
        Task {
            try? await Task.sleep(for: .milliseconds(350))
            action()
        }
    }
}
