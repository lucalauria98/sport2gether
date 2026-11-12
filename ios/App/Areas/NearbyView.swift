import SwiftUI

/// Startseite: kommende Termine in den eigenen Gegenden. Die Karte kommt
/// nur auf Wunsch, ueber den Knopf oben rechts.
struct NearbyView: View {
    let createEvent: () -> Void

    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var model = NearbyModel()
    @State private var showMap = false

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
        .task(id: reloadKey) { await model.load(areas: areas.areas) }
        .fullScreenCover(isPresented: $showMap) {
            AreaMapView()
        }
    }

    /// Neu laden nach jeder Aenderung an Terminen, Konto oder Gegenden.
    private var reloadKey: String {
        "\(session.changes)-\(areas.areas.map(\.id.uuidString).joined())-\(areas.areas.map(\.summary).joined())"
    }

    @ViewBuilder
    private var content: some View {
        List {
            Section {
                NavigationLink(value: AreasRoute()) {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(areas.areas) { area in
                            Label {
                                Text("**\(area.label)**, \(area.summary)")
                            } icon: {
                                Image(systemName: "scope").foregroundStyle(.orange)
                            }
                            .font(.subheadline)
                        }
                    }
                }
                .accessibilityIdentifier("nearby.areas")
            }

            switch model.state {
            case .loading:
                Section { ProgressView().frame(maxWidth: .infinity) }
            case .gone:
                EmptyView()
            case .failed(let message):
                Section {
                    MessageView(text: message) { Task { await model.load(areas: areas.areas) } }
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
                ForEach(days) { day in
                    Section(day.title()) {
                        ForEach(day.events) { event in
                            NavigationLink(value: Route.event(event.id)) { EventListRow(event: event) }
                        }
                    }
                }
            }
        }
        .refreshable { await model.load(areas: areas.areas) }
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
