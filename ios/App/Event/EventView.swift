import SwiftUI

/// Terminseite. Nur Anzeige, Zusagen kommen in einer spaeteren Scheibe.
struct EventView: View {
    @State private var model: EventModel

    init(eventID: String) {
        _model = State(initialValue: EventModel(id: eventID))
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
            case .loaded(let event):
                EventContent(event: event)
            }
        }
        .navigationTitle("Termin")
        .navigationBarTitleDisplayMode(.inline)
        .task { await model.load() }
    }
}

private struct EventContent: View {
    let event: EventDetail

    var body: some View {
        List {
            Section {
                if event.isCancelled {
                    VStack(alignment: .leading, spacing: 4) {
                        Label("Abgesagt", systemImage: "xmark.circle.fill")
                            .font(.headline).foregroundStyle(.red)
                        if let reason = event.cancelReason { Text(reason) }
                    }
                }
                Text(event.title).font(.title2.bold())
                LabeledContent("Aktivität", value: event.activityLabel)
                LabeledContent("Beginn", value: event.startsAt.formatted(date: .complete, time: .shortened))
                LabeledContent("Dauer", value: "\(event.durationMin) Minuten")
                if let description = event.description { Text(description) }
            }

            Section("Teilnehmer") {
                LabeledContent("Zusagen", value: Participation.text(going: event.going, max: event.maxParticipants))
                if let min = event.minParticipants {
                    LabeledContent("Wunschzahl", value: "\(min)")
                }
                if event.waiting > 0 {
                    LabeledContent("Warteliste", value: "\(event.waiting)")
                }
            }

            Section("Ort") {
                Text(event.place.name)
                RouteButton(name: event.place.name, lat: event.place.lat, lon: event.place.lon)
            }
        }
    }
}
