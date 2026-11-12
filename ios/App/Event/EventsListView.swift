import SwiftUI

/// Tab "Termine": die naechsten oeffentlichen Termine oder die eigenen.
struct EventsListView: View {
    @Environment(Session.self) private var session
    @State private var scope = EventsScope.upcoming
    @State private var upcoming = EventsListModel(scope: .upcoming)
    @State private var mine = EventsListModel(scope: .mine)
    @State private var showLogin = false

    var body: some View {
        NavigationStack {
            Group {
                switch scope {
                case .upcoming:
                    EventsList(model: upcoming, empty: {
                        ContentUnavailableView(
                            "Noch keine Termine",
                            systemImage: "calendar.badge.plus",
                            description: Text("Sobald jemand einen Termin anlegt, steht er hier. Oder leg selbst einen an: Tab „Neu“.")
                        )
                    })
                case .mine:
                    if session.isSignedIn {
                        EventsList(model: mine, empty: {
                            ContentUnavailableView(
                                "Noch nichts geplant",
                                systemImage: "figure.run",
                                description: Text("Sag bei einem Termin zu oder leg selbst einen an. Dann steht er hier.")
                            )
                        })
                    } else {
                        ContentUnavailableView {
                            Label("Deine Termine", systemImage: "person.crop.circle.badge.checkmark")
                        } description: {
                            Text("Melde dich an, dann siehst du hier, wo du dabei bist und was du angelegt hast.")
                        } actions: {
                            Button("Anmelden") { showLogin = true }
                                .buttonStyle(.borderedProminent)
                        }
                    }
                }
            }
            .navigationTitle("Termine")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Picker("Anzeige", selection: $scope) {
                        ForEach(EventsScope.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 240)
                    .accessibilityIdentifier("events.scope")
                }
            }
            .appDestinations()
        }
        .task(id: session.changes) {
            if !session.isSignedIn { mine.reset() }
            await upcoming.load()
            if session.isSignedIn { await mine.load() }
        }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um deine Termine zu sehen.")
    }
}

private struct EventsList<Empty: View>: View {
    let model: EventsListModel
    @ViewBuilder let empty: () -> Empty

    var body: some View {
        switch model.state {
        case .loading:
            ProgressView().frame(maxHeight: .infinity)
        case .gone:
            MessageView(text: "Nicht mehr verfügbar", retry: nil)
        case .failed(let message):
            MessageView(text: message) { Task { await model.load() } }
        case .loaded(let days) where days.isEmpty:
            empty()
        case .loaded(let days):
            List {
                ForEach(days) { day in
                    Section(day.title()) {
                        ForEach(day.events) { event in
                            NavigationLink(value: Route.event(event.id)) { EventListRow(event: event) }
                        }
                    }
                }
            }
            .refreshable { await model.load() }
        }
    }
}

private struct EventListRow: View {
    let event: EventListItem

    var body: some View {
        HStack(spacing: 12) {
            Text(event.startsAt.formatted(date: .omitted, time: .shortened))
                .font(.headline.monospacedDigit())
                .frame(width: 56)
                .padding(.vertical, 8)
                .background(.orange.opacity(0.15), in: RoundedRectangle(cornerRadius: 8))

            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.headline)
                    .strikethrough(event.isCancelled)
                Label(event.place.name, systemImage: "mappin.and.ellipse")
                    .font(.subheadline).foregroundStyle(.secondary)
                HStack(spacing: 6) {
                    Text(Participation.text(going: event.going, max: event.maxParticipants))
                        .font(.footnote).foregroundStyle(.secondary)
                    ForEach(EventBadge.badges(for: event), id: \.self) { $0.view }
                }
            }
        }
    }
}

/// Kleine Marken in "Meine Termine".
enum EventBadge: Hashable {
    case cancelled, mine, going, waiting

    static func badges(for event: EventListItem) -> [EventBadge] {
        if event.isCancelled { return [.cancelled] }
        var result: [EventBadge] = []
        if event.isMine == true { result.append(.mine) }
        else if event.myStatus == "in" { result.append(.going) }
        if event.myStatus == "waiting" { result.append(.waiting) }
        return result
    }

    var text: String {
        switch self {
        case .cancelled: "Abgesagt"
        case .mine: "Von dir"
        case .going: "Dabei"
        case .waiting: "Warteliste"
        }
    }

    var color: Color {
        switch self {
        case .cancelled: .red
        case .mine: .blue
        case .going: .green
        case .waiting: .orange
        }
    }

    var view: some View {
        Text(text)
            .font(.caption2.bold())
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .foregroundStyle(color)
            .background(color.opacity(0.15), in: Capsule())
    }
}
