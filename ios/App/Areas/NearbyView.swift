import SwiftUI

/// Startseite: kommende Termine in den eigenen Gegenden. Die Karte kommt
/// nur auf Wunsch, ueber den Knopf oben rechts.
struct NearbyView: View {
    let createEvent: () -> Void

    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var model = NearbyModel()
    @State private var showMap = false
    @State private var selectedID: UUID?
    /// Filter nach Kategorie (E23), nil heisst alles
    @State private var filter: String?

    /// Bei mehreren Gegenden die gewaehlte, sonst die einzige.
    private var selected: Area? {
        areas.areas.first { $0.id == selectedID } ?? areas.areas.first
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("In deiner Nähe")
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showMap = true
                        } label: {
                            Label("Karte", systemImage: "map")
                        }
                        .accessibilityIdentifier("nearby.map")
                    }
                }
                .appDestinations()
                .navigationDestination(for: AreasRoute.self) { _ in AreasView() }
        }
        .task(id: reloadKey) { await model.load(areas: selected.map { [$0] } ?? []) }
        .fullScreenCover(isPresented: $showMap) {
            AreaMapView(focus: selected)
        }
    }

    /// Neu laden nach jeder Aenderung an Terminen, Konto oder Gegenden.
    private var reloadKey: String {
        "\(session.changes)-\(selected?.id.uuidString ?? "")-\(selected?.summary ?? "")-\(selected?.lat ?? 0)"
    }

    @ViewBuilder
    private var content: some View {
        List {
            // Mehrere Gegenden: oben waehlen, die Entfernung gilt dann fuer diese
            if areas.areas.count > 1 {
                Section {
                    AreaTabs(areas: areas.areas, selected: selected?.id) { selectedID = $0 }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                NavigationLink(value: AreasRoute()) {
                    if let area = selected {
                        Label {
                            Text(areas.areas.count > 1 ? "Umkreis \(area.summary)" : "**\(area.label)**, \(area.summary)")
                        } icon: {
                            Image(systemName: "scope").foregroundStyle(.orange)
                        }
                        .font(.subheadline)
                    }
                }
                .accessibilityIdentifier("nearby.areas")
            } footer: {
                if areas.areas.count > 1, let area = selected {
                    Text("Entfernungen von \(area.label) aus.")
                }
            }

            switch model.state {
            case .loading:
                Section { ProgressView().frame(maxWidth: .infinity) }
            case .gone:
                EmptyView()
            case .failed(let message):
                Section {
                    MessageView(text: message) { Task { await model.load(areas: selected.map { [$0] } ?? []) } }
                        .frame(maxWidth: .infinity)
                }
            case .loaded(let days) where days.isEmpty:
                Section {
                    ContentUnavailableView {
                        Label("Gerade nichts los", systemImage: "figure.run")
                    } description: {
                        Text("In deinem Umkreis ist noch nichts geplant. Leg selbst einen Termin an, andere in der Nähe sehen ihn dann hier.")
                    } actions: {
                        Button("Termin anlegen", action: createEvent)
                            .buttonStyle(.borderedProminent)
                        NavigationLink("Umkreis vergrößern", value: AreasRoute())
                    }
                }
            case .loaded(let days):
                let chips = CategoryChip.from(days)
                if chips.count > 1 {
                    Section {
                        CategoryFilterBar(chips: chips, selected: $filter)
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                    }
                }
                let shown = CategoryChip.filter(days, by: filter)
                if shown.isEmpty {
                    Section {
                        Text("Dazu ist gerade nichts geplant.").foregroundStyle(.secondary)
                    }
                }
                ForEach(shown) { day in
                    Section(day.title()) {
                        ForEach(day.events) { event in
                            NavigationLink(value: Route.event(event.id)) { EventListRow(event: event) }
                        }
                    }
                }
            }
        }
        .refreshable { await model.load(areas: selected.map { [$0] } ?? []) }
    }
}

/// Ziel "Gegenden bearbeiten" im Navigationsstapel.
struct AreasRoute: Hashable {}

@MainActor
@Observable
final class NearbyModel {
    var state: LoadState<[EventDay]> = .loading
    private let client: APIClient
    private var loaded = false

    init(client: APIClient = .shared) {
        self.client = client
    }

    /// Laedt neu. Ist schon etwas da, bleibt es stehen, bis die Antwort kommt.
    func load(areas: [Area]) async {
        guard !areas.isEmpty else { return }
        if !loaded { state = .loading }
        do {
            let list: EventList = try await client.post(
                "/api/v1/events/nearby", body: AreasBody(areas: areas.map(AreaPayload.init)))
            state = .loaded(EventDay.group(list.events))
            loaded = true
        } catch {
            if !loaded { state = .from(error) }
        }
    }
}

/// Reiter fuer die Gegenden, waagerecht scrollbar bei langen Namen.
private struct AreaTabs: View {
    let areas: [Area]
    let selected: UUID?
    let select: (UUID) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(areas) { area in
                    let isSelected = area.id == selected
                    Button {
                        select(area.id)
                    } label: {
                        Text(area.label)
                            .font(.subheadline.weight(.semibold))
                            .lineLimit(1)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .foregroundStyle(isSelected ? Color.white : Color.primary)
                            .background(isSelected ? Color.orange : Color(.secondarySystemGroupedBackground),
                                        in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("nearby.area.\(area.label)")
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
            .padding(.vertical, 4)
        }
    }
}

/// Eine Kategorie in der Filterleiste, aus den geladenen Terminen (E23).
struct CategoryChip: Identifiable, Equatable {
    let key: String
    let label: String
    let count: Int
    var id: String { key }

    /// Kategorien in der Reihenfolge, in der sie zuerst vorkommen, mit Anzahl
    static func from(_ days: [EventDay]) -> [CategoryChip] {
        var order: [String] = []
        var labels: [String: String] = [:]
        var counts: [String: Int] = [:]
        for event in days.flatMap(\.events) {
            guard let key = event.category else { continue }
            if counts[key] == nil { order.append(key) }
            labels[key] = event.categoryLabel ?? key
            counts[key, default: 0] += 1
        }
        return order.map { CategoryChip(key: $0, label: labels[$0]!, count: counts[$0]!) }
    }

    /// Nur Termine dieser Kategorie, leere Tage fallen weg
    static func filter(_ days: [EventDay], by key: String?) -> [EventDay] {
        guard let key else { return days }
        return days.compactMap { day in
            let events = day.events.filter { $0.category == key }
            return events.isEmpty ? nil : EventDay(day: day.day, events: events)
        }
    }
}

/// "Alle · Sport · Kaffee und Essen · ..." zum Antippen, waagerecht scrollbar.
private struct CategoryFilterBar: View {
    let chips: [CategoryChip]
    @Binding var selected: String?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("Alle", key: nil)
                ForEach(chips) { chip("\($0.label) \($0.count)", key: $0.key) }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
        }
    }

    private func chip(_ text: String, key: String?) -> some View {
        let on = selected == key
        return Button {
            selected = key
        } label: {
            Text(text)
                .font(.subheadline.weight(on ? .bold : .regular))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .foregroundStyle(on ? Color.white : Color.primary)
                .background(on ? Color.orange : Color(.secondarySystemBackground), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("nearby.filter.\(key ?? "alle")")
    }
}
