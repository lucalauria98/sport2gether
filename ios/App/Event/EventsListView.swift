import SwiftUI

/// Tab "Termine": die naechsten oeffentlichen Termine, nach Tagen gruppiert.
struct EventsListView: View {
    @State private var model = EventsListModel()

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
                case .loaded(let days) where days.isEmpty:
                    ContentUnavailableView(
                        "Noch keine Termine",
                        systemImage: "calendar.badge.plus",
                        description: Text("Sobald jemand einen Termin anlegt, steht er hier.")
                    )
                case .loaded(let days):
                    List {
                        ForEach(days) { day in
                            Section(day.title()) {
                                ForEach(day.events) { event in
                                    NavigationLink(value: event.id) { EventListRow(event: event) }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Termine")
            .navigationDestination(for: String.self) { EventView(eventID: $0) }
            .refreshable { await model.load() }
        }
        .task { await model.load() }
    }
}

private struct EventListRow: View {
    let event: EventListItem

    var body: some View {
        HStack(spacing: 12) {
            VStack {
                Text(event.startsAt.formatted(date: .omitted, time: .shortened))
                    .font(.headline.monospacedDigit())
            }
            .frame(width: 56)
            .padding(.vertical, 8)
            .background(.orange.opacity(0.15), in: RoundedRectangle(cornerRadius: 8))

            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.headline)
                Label(event.place.name, systemImage: "mappin.and.ellipse")
                    .font(.subheadline).foregroundStyle(.secondary)
                Text(Participation.text(going: event.going, max: event.maxParticipants))
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
}
