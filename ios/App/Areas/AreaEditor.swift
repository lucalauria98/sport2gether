import MapKit
import SwiftUI

/// Gegend festlegen: Ort per Standort oder Postleitzahl, Umkreis, alle
/// Sportarten oder nur bestimmte. Beim ersten Start, beim Hinzufuegen und
/// beim Bearbeiten.
struct AreaEditor: View {
    enum Mode {
        case firstStart
        case add
        case edit(Area)
    }

    let mode: Mode
    var finder: any PlaceFinder = PlaceFinders.current

    @Environment(AreaStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var label = ""
    @State private var place: FoundPlace?
    @State private var postalCode = ""
    @State private var radiusKm = 5
    /// Nur bestimmte Kategorien oder Aktivitaeten statt allem
    @State private var onlySome = false
    @State private var sports: [Activity] = []
    @State private var categories: [ActivityCategory] = []
    @State private var searching = false
    @State private var error: String?
    @State private var confirmDelete = false
    @State private var loaded = false

    var body: some View {
        Form {
            if case .firstStart = mode {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Wo machst du Sport?").font(.title2.bold())
                        Text("Wir zeigen dir, was in deiner Nähe los ist. Weitere Orte, etwa deine Arbeit, kannst du später im Profil hinzufügen.")
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }
            }

            placeSection

            if let place {
                Section {
                    AreaPreviewMap(place: place, radiusKm: radiusKm)
                        .frame(height: 220)
                        .listRowInsets(EdgeInsets())
                        .accessibilityIdentifier("area.map")
                }
            }

            if place != nil {
                Section {
                    Picker("Umkreis", selection: $radiusKm) {
                        ForEach(Area.radii, id: \.self) { Text("\($0) km").tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("area.radius")
                } header: {
                    Text("Umkreis")
                } footer: {
                    Text("Termine in diesem Umkreis siehst du auf der Startseite.")
                }

                sportsSection

                if !isFirstStart {
                    Section("Name") {
                        TextField("Zuhause, Arbeit …", text: $label)
                            .accessibilityIdentifier("area.label")
                    }
                }

                if case .edit = mode {
                    Section {
                        Button("Gegend entfernen", role: .destructive) { confirmDelete = true }
                    }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            // Fest unten, die Karte schiebt sonst den Knopf aus dem Bild
            if place != nil {
                Button {
                    save()
                } label: {
                    Text(isFirstStart ? "Los geht’s" : "Sichern")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .padding(.horizontal)
                .padding(.vertical, 10)
                .background(.bar)
                .accessibilityIdentifier("area.save")
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .disabled(searching)
        .onAppear(perform: fill)
        .confirmationDialog("Gegend entfernen?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Entfernen", role: .destructive) {
                if case .edit(let area) = mode { store.remove(area) }
                dismiss()
            }
        }
    }

    // MARK: Abschnitte

    @ViewBuilder
    private var placeSection: some View {
        Section {
            if let place {
                LabeledContent("Ort", value: place.name)
                    .accessibilityIdentifier("area.place")
                Button("Anderen Ort wählen") {
                    self.place = nil
                    postalCode = ""
                }
            } else {
                Button {
                    Task { await useLocation() }
                } label: {
                    Label("Meinen Standort verwenden", systemImage: "location.fill")
                }
                .accessibilityIdentifier("area.useLocation")

                HStack {
                    TextField("Postleitzahl oder Ort", text: $postalCode)
                        .textContentType(.postalCode)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .onSubmit { Task { await search() } }
                        .accessibilityIdentifier("area.postalCode")
                    Button("Suchen") { Task { await search() } }
                        .disabled(postalCode.trimmingCharacters(in: .whitespaces).count < 2)
                        .accessibilityIdentifier("area.search")
                }
            }
            if searching { ProgressView() }
            if let error {
                Text(error).foregroundStyle(.red).accessibilityIdentifier("area.error")
            }
        } header: {
            Text("Ort")
        } footer: {
            if place == nil {
                Text("Der Standort wird nur einmal bestimmt und auf etwa einen Kilometer gerundet. Die App verfolgt nicht, wo du bist.")
            }
        }
    }

    /// Alles oder nur bestimmte Kategorien und Aktivitaeten (E23)
    private var sportsSection: some View {
        Section {
            Picker("Was", selection: $onlySome.animation()) {
                Text("Alles").tag(false)
                Text("Nur bestimmte").tag(true)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("area.sportsMode")
            if onlySome {
                NavigationLink {
                    SportsPicker(selection: $sports, categorySelection: $categories)
                } label: {
                    let chosen = categories.map(\.label) + sports.map(\.label)
                    LabeledContent("Welche", value: chosen.isEmpty ? "Noch nichts" : chosen.formatted(.list(type: .and)))
                }
                .accessibilityIdentifier("area.sports")
            }
        } header: {
            Text("Was willst du sehen?")
        } footer: {
            Text(onlySome
                 ? "Auf der Startseite und in Nachrichten nur das, etwa „Kaffee und Essen“ oder nur Fußball. Ohne Auswahl bleibt es bei allem."
                 : "Alles, was in deinem Umkreis los ist: Sport, Kaffee, Spiele, Kultur und mehr.")
        }
    }

    // MARK: Ablauf

    private var isFirstStart: Bool {
        if case .firstStart = mode { return true }
        return false
    }

    private var title: String {
        switch mode {
        case .firstStart: "Willkommen"
        case .add: "Neue Gegend"
        case .edit: "Gegend"
        }
    }

    private func fill() {
        guard !loaded else { return }
        loaded = true
        if case .edit(let area) = mode {
            label = area.label
            place = FoundPlace(name: area.label, lat: area.lat, lon: area.lon)
            radiusKm = area.radiusKm
            sports = area.sports
            categories = area.categories
            onlySome = !area.everything
        }
    }

    private func search() async {
        await find { try await finder.search(postalCode) }
    }

    private func useLocation() async {
        await find { try await finder.currentLocation() }
    }

    private func find(_ lookup: () async throws -> FoundPlace) async {
        searching = true
        defer { searching = false }
        do {
            let found = try await lookup()
            place = found
            if label.isEmpty || isFirstStart { label = found.name }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func save() {
        guard let place else { return }
        var area = Area(
            label: label.trimmingCharacters(in: .whitespaces).isEmpty ? place.name : label.trimmingCharacters(in: .whitespaces),
            lat: place.lat, lon: place.lon, radiusKm: radiusKm,
            sports: onlySome ? sports : [],
            categories: onlySome ? categories : []
        )
        if case .edit(let existing) = mode { area.id = existing.id }
        store.save(area)
        if !isFirstStart { dismiss() }
    }
}

/// Mehrfachauswahl aus der festen Liste der Aktivitaeten, mit Suche. Fehlt
/// etwas, laesst es sich vorschlagen (KONZEPT.md E4: zentral ergaenzt).
struct SportsPicker: View {
    @Binding var selection: [Activity]
    /// Ganze Kategorien (E23), etwa "Kaffee und Essen"
    var categorySelection: Binding<[ActivityCategory]>? = nil
    var client: APIClient = .shared
    @State private var all: [Activity] = []
    @State private var categories: [ActivityCategory] = []
    @State private var error: String?
    @State private var query = ""
    @State private var suggested: String?

    private var trimmed: String { query.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        let found = EventFormModel.filter(all, query)
        List {
            if let error {
                Text(error).foregroundStyle(.red)
            }
            if !trimmed.isEmpty, found.isEmpty, !all.isEmpty {
                Section {
                    if suggested == trimmed {
                        Label("Danke, „\(trimmed)“ ist notiert. Wir ergänzen die Liste von Hand.",
                              systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                            .accessibilityIdentifier("sport.suggested")
                    } else {
                        Button {
                            Task { await suggest(trimmed) }
                        } label: {
                            Label("„\(trimmed)“ vorschlagen", systemImage: "plus.bubble")
                        }
                        .accessibilityIdentifier("sport.suggest")
                    }
                } header: {
                    Text("„\(trimmed)“ gibt es noch nicht")
                } footer: {
                    Text("Die Liste ist fest, damit „Fußball“ und „Fussball“ nicht zwei Sportarten sind. Im Termin selbst kannst du jede Aktivität eintragen.")
                }
            }
            if categories.isEmpty || !trimmed.isEmpty {
                ForEach(found, id: \.self) { activityRow($0) }
            } else {
                // Je Kategorie: alles daraus, oder einzelne Aktivitaeten
                ForEach(categories) { category in
                    Section(category.title) {
                        if let categorySelection {
                            let whole = categorySelection.wrappedValue.contains(category)
                            Button {
                                if whole { categorySelection.wrappedValue.removeAll { $0 == category } }
                                else { categorySelection.wrappedValue.append(category) }
                            } label: {
                                HStack {
                                    Text("Alles aus \(category.label)").bold()
                                    Spacer()
                                    if whole { Image(systemName: "checkmark").foregroundStyle(.orange) }
                                }
                            }
                            .tint(.primary)
                            .accessibilityIdentifier("interest.cat.\(category.key)")
                            if !whole {
                                ForEach(found.filter { $0.category == category.key }, id: \.self) { activityRow($0) }
                            }
                        } else {
                            ForEach(found.filter { $0.category == category.key }, id: \.self) { activityRow($0) }
                        }
                    }
                }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Aktivität suchen")
        .navigationTitle("Was interessiert dich?")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard all.isEmpty else { return }
            do {
                let response: ActivitiesResponse = try await client.get("/api/v1/activities")
                all = response.all
                categories = response.categories ?? []
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func activityRow(_ activity: Activity) -> some View {
        Button {
            toggle(activity)
        } label: {
            HStack {
                Text(activity.label)
                Spacer()
                if selection.contains(activity) {
                    Image(systemName: "checkmark").foregroundStyle(.orange)
                }
            }
        }
        .tint(.primary)
        .accessibilityIdentifier("sport.\(activity.key)")
    }

    private func toggle(_ activity: Activity) {
        if let i = selection.firstIndex(of: activity) {
            selection.remove(at: i)
        } else {
            selection.append(activity)
        }
    }

    private func suggest(_ text: String) async {
        do {
            let _: OKResponse = try await client.post("/api/v1/activities/suggest", body: ["text": text])
            suggested = text
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Vorschau: der Ort und sein Umkreis als Kreis. Folgt dem gewaehlten Umkreis.
struct AreaPreviewMap: View {
    let place: FoundPlace
    let radiusKm: Int

    @State private var position: MapCameraPosition = .automatic

    private var center: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
    }

    private var shownKm: Int { radiusKm }

    var body: some View {
        Map(position: $position, interactionModes: []) {
            MapCircle(center: center, radius: CLLocationDistance(radiusKm * 1000))
                .foregroundStyle(.orange.opacity(0.12))
                .stroke(.orange, lineWidth: 2)
            Marker(place.name, systemImage: "scope", coordinate: center)
                .tint(.orange)
        }
        .onAppear(perform: fit)
        .onChange(of: shownKm) { withAnimation { fit() } }
        .onChange(of: place) { withAnimation { fit() } }
    }

    private func fit() {
        let delta = Double(shownKm) * 2.6 / 111
        position = .region(MKCoordinateRegion(
            center: center, span: MKCoordinateSpan(latitudeDelta: delta, longitudeDelta: delta)))
    }
}
