import SwiftUI

/// Gegend festlegen: Ort per Standort oder Postleitzahl, Umkreis, optional
/// Lieblingssportarten mit groesserem Umkreis. Beim ersten Start, beim
/// Hinzufuegen und beim Bearbeiten.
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
    @State private var favorites: [Activity] = []
    @State private var favoritesRadiusKm = 20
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

                if radiusKm < Area.radii.last! { favoritesSection }

                if !isFirstStart {
                    Section("Name") {
                        TextField("Zuhause, Arbeit …", text: $label)
                            .accessibilityIdentifier("area.label")
                    }
                }

                Section {
                    Button {
                        save()
                    } label: {
                        Text(isFirstStart ? "Los geht’s" : "Sichern")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                    }
                    .accessibilityIdentifier("area.save")
                }

                if case .edit = mode {
                    Section {
                        Button("Gegend entfernen", role: .destructive) { confirmDelete = true }
                    }
                }
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .disabled(searching)
        .onAppear(perform: fill)
        .onChange(of: radiusKm) { _, new in
            // Der groessere Umkreis muss groesser bleiben
            if favoritesRadiusKm <= new {
                favoritesRadiusKm = Area.radii.first { $0 > new } ?? Area.radii.last!
            }
        }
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
                    TextField("Postleitzahl", text: $postalCode)
                        .keyboardType(.numberPad)
                        .textContentType(.postalCode)
                        .accessibilityIdentifier("area.postalCode")
                        .onChange(of: postalCode) { _, new in
                            let digits = String(new.filter(\.isNumber).prefix(5))
                            if digits != new { postalCode = digits }
                        }
                    Button("Suchen") { Task { await search() } }
                        .disabled(postalCode.count != 5)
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

    private var favoritesSection: some View {
        Section {
            NavigationLink {
                SportsPicker(selection: $favorites)
            } label: {
                LabeledContent("Sportarten",
                               value: favorites.isEmpty ? "Keine" : favorites.map(\.label).formatted(.list(type: .and)))
            }
            .accessibilityIdentifier("area.favorites")
            if !favorites.isEmpty {
                Picker("Umkreis dafür", selection: $favoritesRadiusKm) {
                    ForEach(Area.radii.filter { $0 > radiusKm }, id: \.self) { Text("\($0) km").tag($0) }
                }
                .accessibilityIdentifier("area.favoritesRadius")
            }
        } header: {
            Text("Lieblingssportarten weiter weg")
        } footer: {
            Text("Zum Beispiel alles bis 5 km, aber Fußball bis 20 km. Freiwillig.")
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
            favorites = area.favorites
            favoritesRadiusKm = area.favoritesRadiusKm ?? 20
        }
    }

    private func search() async {
        await find { try await finder.postalCode(postalCode) }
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
        let far = favoritesRadiusKm > radiusKm ? favoritesRadiusKm : Area.radii.first { $0 > radiusKm }
        var area = Area(
            label: label.trimmingCharacters(in: .whitespaces).isEmpty ? place.name : label.trimmingCharacters(in: .whitespaces),
            lat: place.lat, lon: place.lon, radiusKm: radiusKm,
            favorites: favorites, favoritesRadiusKm: favorites.isEmpty ? nil : far
        )
        if case .edit(let existing) = mode { area.id = existing.id }
        store.save(area)
        if !isFirstStart { dismiss() }
    }
}

/// Mehrfachauswahl aus der festen Liste der Aktivitaeten.
struct SportsPicker: View {
    @Binding var selection: [Activity]
    var client: APIClient = .shared
    @State private var all: [Activity] = []
    @State private var error: String?

    var body: some View {
        List {
            if let error {
                Text(error).foregroundStyle(.red)
            }
            ForEach(all, id: \.self) { activity in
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
        }
        .navigationTitle("Sportarten")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard all.isEmpty else { return }
            do {
                let response: ActivitiesResponse = try await client.get("/api/v1/activities")
                all = response.all
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func toggle(_ activity: Activity) {
        if let i = selection.firstIndex(of: activity) {
            selection.remove(at: i)
        } else {
            selection.append(activity)
        }
    }
}
