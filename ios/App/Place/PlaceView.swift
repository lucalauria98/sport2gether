import SwiftUI

/// Ortsseite: Name, Ausstattung, kommende Termine, Route.
struct PlaceView: View {
    let placeID: String
    let fallbackName: String
    @State private var model: PlaceModel

    init(placeID: String, fallbackName: String) {
        self.placeID = placeID
        self.fallbackName = fallbackName
        _model = State(initialValue: PlaceModel(id: placeID))
    }

    var body: some View {
        NavigationStack {
            Group {
                switch model.state {
                case .loading:
                    ProgressView()
                case .gone:
                    MessageView(text: "Nicht mehr verfügbar", retry: nil)
                case .failed(let message):
                    MessageView(text: message) { Task { await model.load() } }
                case .loaded(let place):
                    PlaceContent(place: place)
                }
            }
            .navigationTitle(fallbackName)
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: String.self) { EventView(eventID: $0) }
        }
        .task { await model.load() }
    }
}

private struct PlaceContent: View {
    let place: PlaceDetail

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
            }

            Section("Kommende Termine") {
                if place.events.isEmpty {
                    Text("Noch keine Termine.").foregroundStyle(.secondary)
                }
                ForEach(place.events) { event in
                    NavigationLink(value: event.id) { EventRow(event: event) }
                }
            }
        }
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
