import SwiftUI

/// Termin anlegen oder bearbeiten. Pruefen tut der Server, das Formular
/// zeigt seine Meldung am passenden Feld.
struct EventFormView: View {
    let onSaved: (EventDetail) -> Void
    /// Beim Konflikt: lieber dem bestehenden Termin anschliessen
    var onOpenEvent: (String) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss
    @State private var model: EventFormModel

    init(
        mode: EventFormModel.Mode,
        onOpenEvent: @escaping (String) -> Void = { _ in },
        onSaved: @escaping (EventDetail) -> Void
    ) {
        _model = State(initialValue: EventFormModel(mode: mode))
        self.onOpenEvent = onOpenEvent
        self.onSaved = onSaved
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
            Form {
                Color.clear.frame(height: 0).listRowBackground(Color.clear).id("top")
                if !model.conflicts.isEmpty { conflictSection }
                if let general = model.generalError {
                    Section { errorText(general) }
                }

                Section {
                    LabeledContent(model.meetpoint == nil ? "Ort" : "Treffpunkt", value: model.placeName)
                    NavigationLink {
                        ActivityPicker(selection: $model.activityChoice, custom: $model.customActivity,
                                       suggested: model.suggested, others: model.others)
                    } label: {
                        LabeledContent("Was macht ihr?", value: model.activityDisplay)
                    }
                    .accessibilityIdentifier("form.activity")

                    if model.activityChoice == EventFormModel.customTag {
                        TextField("Was macht ihr? Yoga, Bierpong …", text: $model.customActivity)
                            .accessibilityIdentifier("form.customActivity")
                    }
                } footer: {
                    fieldFooter(model.error(for: "activity"),
                                hint: "Frei wählbar. Yoga auf dem Fußballplatz ist ausdrücklich erlaubt.")
                }
                .id("activity")

                Section {
                    DatePicker("Beginn", selection: $model.startsAt, in: Date.now...,
                               displayedComponents: [.date, .hourAndMinute])
                        .accessibilityIdentifier("form.startsAt")
                    Picker("Dauer", selection: $model.durationMin) {
                        ForEach(model.durationChoices, id: \.self) {
                            Text(EventFormModel.durationLabel($0)).tag($0)
                        }
                    }
                    .accessibilityIdentifier("form.duration")
                    if !model.isEditing {
                        Picker("Wiederholen", selection: $model.repetition.animation()) {
                            ForEach(EventFormModel.Repetition.allCases) { Text($0.label).tag($0) }
                        }
                        .accessibilityIdentifier("form.repeat")
                        if let summary = model.repetitionSummary {
                            VStack(alignment: .leading, spacing: 8) {
                                WeekdayChips(model: model)
                                Text(summary)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                    .accessibilityIdentifier("form.repeatSummary")
                            }
                            .padding(.vertical, 4)
                        }
                    }
                } footer: {
                    fieldFooter(
                        model.error(for: "starts_at", "duration_min", "repeat", "repeat_days"),
                        hint: model.repetition == .never ? nil
                            : "Der Tag des ersten Termins ist immer dabei. Es stehen immer die nächsten Termine fest, bei mehreren Tagen eine Woche, jeder mit eigenen Zusagen. Ein Gruppenchat für alle. Sagt zweimal hintereinander niemand zu, pausiert die Serie."
                    )
                }
                .id("time")

                Section {
                    Toggle("Teilnehmerzahl begrenzen", isOn: $model.limitMax.animation())
                        .accessibilityIdentifier("form.limitMax")
                    if model.limitMax {
                        Stepper("Höchstens \(model.maxParticipants)", value: $model.maxParticipants, in: 2...200)
                    }
                    Toggle("Wunschzahl angeben", isOn: $model.limitMin.animation())
                    if model.limitMin {
                        Stepper("Schön wären \(model.minParticipants)", value: $model.minParticipants, in: 2...200)
                    }
                } footer: {
                    fieldFooter(
                        model.error(for: "max_participants", "min_participants"),
                        hint: "Ist es voll, kommen weitere auf die Warteliste und rücken automatisch nach. Die Wunschzahl ist nur ein Ziel, der Termin findet trotzdem statt."
                    )
                }
                .id("people")

                Section {
                    TextField("Überschrift (freiwillig)", text: $model.title, prompt: Text("5 gegen 5, wir brauchen noch Leute"))
                        .accessibilityIdentifier("form.title")
                    TextField("Hinweise (freiwillig)", text: $model.details,
                              prompt: Text("Bringt helle und dunkle Trikots mit. Bälle sind da."),
                              axis: .vertical)
                        .lineLimit(3...6)
                } footer: {
                    fieldFooter(model.error(for: "title", "description"), hint: nil)
                }
                .id("text")

                if !model.isEditing {
                    Section {
                        Toggle("Nur mit Einladungslink", isOn: $model.linkOnly)
                            .accessibilityIdentifier("form.linkOnly")
                    } footer: {
                        Text(model.linkOnly
                             ? "Der Termin steht auf keiner Karte und in keiner Liste. Nach dem Anlegen teilst du den Link mit „Einladen“, etwa in eurer WhatsApp-Gruppe."
                             : model.meetpoint != nil
                                ? "Alle in der Gegend sehen den Treffpunkt. Trefft ihr euch bei jemandem zu Hause, schalte das besser ein."
                                : "Alle in der Gegend sehen den Termin und können zusagen.")
                    }
                }

            }
            // Konflikt oder Fehler: dorthin springen, sonst sieht man ihn nicht
            .onChange(of: model.conflicts) { _, new in
                if !new.isEmpty { withAnimation { proxy.scrollTo("top", anchor: .top) } }
            }
            .onChange(of: model.error) { _, new in
                guard new != nil else { return }
                withAnimation { proxy.scrollTo(Self.section(for: model.errorField), anchor: .top) }
            }
            }
            .safeAreaInset(edge: .bottom) {
                // Fest unten, das Formular ist laenger als der Bildschirm
                VStack(spacing: 6) {
                    Button {
                        Task { await save(force: false) }
                    } label: {
                        HStack {
                            Spacer()
                            Text(model.isEditing ? "Änderungen sichern" : "Termin anlegen").font(.headline)
                            if model.busy { ProgressView().padding(.leading, 8) }
                            Spacer()
                        }
                        .padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!model.canSave)
                    .accessibilityIdentifier("form.save")
                    if !model.isEditing {
                        Text("Du bist automatisch dabei.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal)
                .padding(.vertical, 10)
                .background(.bar)
            }
            .navigationTitle(model.isEditing ? "Termin bearbeiten" : "Neuer Termin")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { dismiss() }
                }
            }
            .task { await model.loadActivities() }
        }
        .interactiveDismissDisabled(model.busy)
    }

    /// Konfliktanzeige statt Sperre (KONZEPT.md E14): anschliessen oder trotzdem anlegen.
    private var conflictSection: some View {
        Section {
            ForEach(model.conflicts) { other in
                Button {
                    dismiss()
                    onOpenEvent(other.id)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(other.title).font(.headline)
                        Text("\(other.startsAt.formatted(date: .omitted, time: .shortened)) Uhr · \(Participation.text(going: other.going, max: other.maxParticipants))")
                            .font(.subheadline).foregroundStyle(.secondary)
                        Text("Ansehen und zusagen").font(.subheadline).foregroundStyle(.tint)
                    }
                }
            }
            Button("Trotzdem eigenen Termin anlegen") {
                Task { await save(force: true) }
            }
            .accessibilityIdentifier("form.force")
        } header: {
            // Nur die Ueberschrift kennzeichnen. Am ganzen Abschnitt wuerde die
            // Kennung die der Knoepfe darin ueberdecken (form.force).
            Text("Hier ist zu der Zeit schon etwas los")
                .accessibilityIdentifier("form.conflicts")
        } footer: {
            Text("Schließ dich an, dann seid ihr mehr. Oder leg trotzdem deinen eigenen Termin an, der Platz gehört niemandem.")
        }
    }

    /// Abschnitt zu einem Feld aus der Fehlermeldung des Servers
    static func section(for field: String?) -> String {
        switch field {
        case "activity": "activity"
        case "starts_at", "duration_min", "repeat", "repeat_days": "time"
        case "max_participants", "min_participants": "people"
        case "title", "description": "text"
        default: "top"
        }
    }

    @ViewBuilder
    private func fieldFooter(_ error: String?, hint: String?) -> some View {
        if let error {
            errorText(error)
        } else if let hint {
            Text(hint)
        }
    }

    private func errorText(_ text: String) -> some View {
        Label(text, systemImage: "exclamationmark.triangle.fill")
            .foregroundStyle(.red)
            .accessibilityIdentifier("form.error")
    }

    private func save(force: Bool) async {
        if let saved = await model.save(force: force) {
            onSaved(saved)
            dismiss()
        }
    }
}

/// Auswahl der Aktivitaet: erst was zum Ort passt, dann eigene Eingabe, dann
/// die ganze feste Liste (KONZEPT.md E4).
struct ActivityPicker: View {
    @Binding var selection: String
    @Binding var custom: String
    let suggested: [Activity]
    let others: [Activity]
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    private var trimmed: String { query.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        let foundSuggested = EventFormModel.filter(suggested, query)
        let foundOthers = EventFormModel.filter(others, query)
        List {
            // Gibt es das Gesuchte nicht, wird es die eigene Aktivitaet
            if !trimmed.isEmpty, !(suggested + others).contains(where: {
                $0.label.caseInsensitiveCompare(trimmed) == .orderedSame
            }) {
                Section {
                    Button {
                        custom = trimmed
                        selection = EventFormModel.customTag
                        dismiss()
                    } label: {
                        Label("„\(trimmed)“ verwenden", systemImage: "plus.circle")
                    }
                    .accessibilityIdentifier("activity.useQuery")
                } footer: {
                    Text("Die Aktivität ist frei. Fehlt sie in der Liste, steht sie trotzdem so im Termin.")
                }
            }
            if !foundSuggested.isEmpty {
                Section("Passt zu diesem Ort") {
                    ForEach(foundSuggested, id: \.self) { row($0.label, tag: $0.label) }
                }
            }
            if trimmed.isEmpty {
                Section {
                    row("Etwas anderes …", tag: EventFormModel.customTag)
                } footer: {
                    Text("Yoga auf dem Fußballplatz oder Bierpong auf der Wiese: Die Aktivität ist frei.")
                }
            }
            if !foundOthers.isEmpty {
                Section(suggested.isEmpty ? "Aktivitäten" : "Weitere Aktivitäten") {
                    ForEach(foundOthers, id: \.self) { row($0.label, tag: $0.label) }
                }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Aktivität suchen")
        .navigationTitle("Was macht ihr?")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func row(_ label: String, tag: String) -> some View {
        Button {
            selection = tag
            dismiss()
        } label: {
            HStack {
                Text(label)
                Spacer()
                if selection == tag {
                    Image(systemName: "checkmark").foregroundStyle(.orange)
                }
            }
        }
        .tint(.primary)
        .accessibilityIdentifier(tag == EventFormModel.customTag ? "activity.custom" : "activity.\(label)")
    }
}

/// Mo bis So zum Antippen. Der Tag des ersten Termins ist fest gewaehlt.
private struct WeekdayChips: View {
    let model: EventFormModel

    var body: some View {
        HStack(spacing: 6) {
            ForEach(1...7, id: \.self) { day in
                let selected = model.repeatDays.contains(day)
                let fixed = day == model.startWeekday
                Button {
                    model.toggleDay(day)
                } label: {
                    Text(Weekday.short[day - 1])
                        .font(.subheadline.weight(selected ? .bold : .regular))
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .foregroundStyle(selected ? Color.white : Color.primary)
                        .background(selected ? Color.accentColor : Color(.secondarySystemBackground),
                                    in: RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
                // Nicht .disabled: das graut aus, als waere der Tag nicht dabei
                .allowsHitTesting(!fixed)
                .accessibilityLabel(Weekday.names[day - 1])
                .accessibilityValue(fixed ? "Tag des ersten Termins" : selected ? "ausgewählt" : "")
                .accessibilityIdentifier("form.day.\(day)")
            }
        }
    }
}
