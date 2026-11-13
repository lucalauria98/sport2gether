import SwiftUI

/// Ortsseite als Blatt ueber der Karte, mit eigenem Navigationsstapel.
struct PlaceSheet: View {
    let placeID: String
    let fallbackName: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            PlaceScreen(placeID: placeID, fallbackName: fallbackName)
                .appDestinations()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Schließen") { dismiss() }
                    }
                }
        }
    }
}

/// Ortsseite: Name, Ausstattung, kommende Termine, Termin anlegen.
struct PlaceScreen: View {
    let fallbackName: String
    @Environment(Session.self) private var session
    @State private var model: PlaceModel
    @State private var showLogin = false
    @State private var showForm = false
    @State private var openEventID: String?
    @State private var pendingEventID: String?

    init(placeID: String, fallbackName: String) {
        self.fallbackName = fallbackName
        _model = State(initialValue: PlaceModel(id: placeID))
    }

    var body: some View {
        Group {
            switch model.state {
            case .loading:
                ProgressView()
            case .gone:
                MessageView(text: "Nicht mehr verfügbar", retry: nil)
            case .failed(let message):
                MessageView(text: message) { Task { await model.load() } }
            case .loaded(let place):
                PlaceContent(place: place, create: create)
            }
        }
        .navigationTitle(fallbackName)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: session.changes) { await model.load() }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um einen Termin anzulegen.") {
            showForm = true
        }
        .sheet(isPresented: $showForm, onDismiss: {
            // Erst wenn das Formular zu ist, zum neuen Termin wechseln
            if let id = pendingEventID {
                pendingEventID = nil
                openEventID = id
            }
        }) {
            if let place = model.place {
                EventFormView(
                    mode: .create(placeID: place.id, placeName: place.name),
                    onOpenEvent: { pendingEventID = $0 },
                    onSaved: { saved in
                        pendingEventID = saved.id
                        session.didChange()
                    }
                )
            }
        }
        .navigationDestination(item: $openEventID) { EventView(eventID: $0) }
    }

    private func create() {
        if session.isSignedIn {
            showForm = true
        } else {
            showLogin = true
        }
    }
}

private struct PlaceContent: View {
    let place: PlaceDetail
    let create: () -> Void
    @State private var poster: Poster?

    var body: some View {
        List {
            Section {
                if let street = place.street { Text(street) }
                LabeledContent("Zugang", value: place.access.label + (place.isPaid ? ", kostenpflichtig" : ""))
                if !place.features.isEmpty {
                    LabeledContent("Ausstattung", value: place.features.map(\.label).joined(separator: ", "))
                }
                if let description = place.description { Text(description) }
                RouteButton(name: place.name, lat: place.lat, lon: place.lon)
                if let made = Poster(place: place) {
                    Button("Aushang mit QR-Code", systemImage: "qrcode") { poster = made }
                        .accessibilityIdentifier("place.poster")
                }
            }

            Section {
                Button(action: create) {
                    Label("Termin anlegen", systemImage: "plus.circle.fill")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
                .accessibilityIdentifier("place.create")
            } footer: {
                Text("Leg fest, wann ihr hier was macht. Andere sehen es auf der Karte und können zusagen.")
            }

            Section("Kommende Termine") {
                if place.events.isEmpty {
                    Text("Noch keine Termine.").foregroundStyle(.secondary)
                }
                ForEach(place.events) { event in
                    NavigationLink(value: Route.event(event.id)) { EventRow(event: event) }
                }
            }
        }
        .sheet(item: $poster) { PosterSheet(poster: $0) }
    }
}

private struct EventRow: View {
    let event: EventSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(event.title).font(.headline)
                if event.isCancelled {
                    Text("Abgesagt").font(.caption.bold()).foregroundStyle(.red)
                }
            }
            Text(event.startsAt.formatted(date: .abbreviated, time: .shortened))
                .font(.subheadline)
            Text(Participation.text(going: event.going, max: event.maxParticipants))
                .font(.footnote).foregroundStyle(.secondary)
        }
        .strikethrough(event.isCancelled)
    }
}

/// Text "3 von 10 dabei".
enum Participation {
    static func text(going: Int, max: Int?) -> String {
        if let max { return "\(going) von \(max) dabei" }
        return "\(going) dabei"
    }
}
