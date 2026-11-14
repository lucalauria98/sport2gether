import SwiftUI

/// Tab "Meine Termine": wo man dabei ist, wartet oder was man angelegt hat.
struct MyEventsView: View {
    @Environment(Session.self) private var session
    @State private var mine = EventsListModel(scope: .mine)
    @State private var showLogin = false

    var body: some View {
        NavigationStack {
            Group {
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
                            .accessibilityIdentifier("mine.signIn")
                    }
                }
            }
            .navigationTitle("Meine Termine")
            .appDestinations()
        }
        .task(id: session.changes) {
            if session.isSignedIn { await mine.load() } else { mine.reset() }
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

/// Zeile in Terminlisten. Links Uhrzeit und Aktivitaet, rechts die eigene
/// Ueberschrift (oder der Ort), darunter Ort, Zusagen, Entfernung, Marken.
struct EventListRow: View {
    let event: EventListItem

    /// Hat der Termin eine eigene Ueberschrift, oder ist sie nur die Aktivitaet?
    private var hasOwnTitle: Bool {
        event.title.caseInsensitiveCompare(event.activityLabel) != .orderedSame
            && event.title.caseInsensitiveCompare(event.activity) != .orderedSame
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(spacing: 2) {
                Text(event.startsAt.formatted(date: .omitted, time: .shortened))
                    .font(.headline.monospacedDigit())
                Text(event.activityLabel)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.orange)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
            }
            .frame(width: 76)
            .padding(.vertical, 8)
            .background(.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))

            VStack(alignment: .leading, spacing: 3) {
                Text(hasOwnTitle ? event.title : event.place.name)
                    .font(.headline)
                    .lineLimit(2)
                    .strikethrough(event.isCancelled)
                if hasOwnTitle {
                    HStack(spacing: 4) {
                        Image(systemName: "mappin.and.ellipse").accessibilityHidden(true)
                        Text(event.place.name).lineLimit(1)
                    }
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                }
                HStack(spacing: 6) {
                    Text(details)
                        .font(.footnote).foregroundStyle(.secondary)
                        .lineLimit(1)
                    ForEach(EventBadge.badges(for: event), id: \.self) { $0.view }
                }
                if let audience = event.audience {
                    Text(audience)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                if event.chatUnread > 0 {
                    Label(event.chatUnread == 1 ? "1 neue Nachricht" : "\(event.chatUnread) neue Nachrichten",
                          systemImage: "bubble.left.fill")
                        .font(.caption.bold())
                        .foregroundStyle(.orange)
                        .accessibilityIdentifier("list.chatUnread")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }

    /// "4 von 10 dabei · 3,8 km"
    private var details: String {
        var parts = [Participation.text(going: event.going, max: event.maxParticipants)]
        if let distance = event.distanceM { parts.append(Distance.text(meters: distance)) }
        return parts.joined(separator: " · ")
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

/// "800 m", "2,4 km", "12 km"
enum Distance {
    static func text(meters: Int) -> String {
        if meters < 1000 { return "\(max(100, (meters / 100) * 100)) m" }
        let km = Double(meters) / 1000
        if km < 10 { return "\(km.formatted(.number.precision(.fractionLength(1)))) km" }
        return "\(Int(km.rounded())) km"
    }
}
