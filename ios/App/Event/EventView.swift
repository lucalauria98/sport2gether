import SwiftUI

/// Terminseite: alles zum Termin, unten der Knopf zum Zusagen.
struct EventView: View {
    @Environment(Session.self) private var session
    @State private var model: EventModel
    @State private var showLogin = false
    @State private var showEdit = false
    @State private var report: ReportTarget?
    @State private var confirmLeave = false
    @State private var confirmCancel = false
    @State private var confirmEndSeries = false
    @State private var showCalendar = false
    @State private var poster: Poster?
    @State private var cancelReason = ""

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
                content(event)
            }
        }
        .navigationTitle("Termin")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let event = model.event, let url = event.shareURL, event.isOpen {
                ToolbarItem(placement: .primaryAction) {
                    ShareLink(item: url, message: Text(event.inviteText)) {
                        Label("Einladen", systemImage: "square.and.arrow.up")
                    }
                    .accessibilityIdentifier("event.share")
                }
            }
            if let event = model.event {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button("Termin melden", systemImage: "flag") {
                            report = .event(id: event.id, title: event.title)
                        }
                    } label: {
                        Label("Mehr", systemImage: "ellipsis.circle")
                    }
                    .accessibilityIdentifier("event.more")
                }
            }
        }
        .task(id: session.changes) { await model.load() }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um zuzusagen.") {
            Task { await join() }
        }
        .sheet(isPresented: $showEdit) {
            if let event = model.event {
                EventFormView(mode: .edit(event)) { updated in
                    model.replace(with: updated)
                    session.didChange()
                }
            }
        }
        .sheet(item: $report) { target in
            ReportView(target: target)
        }
    }

    private func content(_ event: EventDetail) -> some View {
        List {
            EventInfoSection(event: event)

            if event.isOpen {
                Section {
                    Button("In Kalender eintragen", systemImage: "calendar.badge.plus") { showCalendar = true }
                        .accessibilityIdentifier("event.calendar")
                    // Nur mit Link: aushaengen darf nur, wer den Termin angelegt hat
                    if !event.isLinkOnly || event.canEdit, let made = Poster(event: event) {
                        Button("Aushang mit QR-Code", systemImage: "qrcode") { poster = made }
                            .accessibilityIdentifier("event.poster")
                    }
                }
            }

            if let chat = event.chat {
                chatSection(event, chat)
            }

            // Nach dem Termin (E22): wer war da, Daumen hoch
            if let after = event.after, after.canConfirm {
                AttendanceSection(event: event, confirmed: after.confirmed, myID: session.me?.id, model: model)
            }
            if event.participants.contains(where: { $0.canKudos == true }) {
                KudosSection(event: event, model: model)
            }

            Section("Teilnehmer") {
                LabeledContent("Zusagen", value: Participation.text(going: event.going, max: event.maxParticipants))
                    .accessibilityIdentifier("event.going")
                if let min = event.minParticipants {
                    LabeledContent("Wunschzahl", value: "\(min)")
                }
                if event.waiting > 0 {
                    LabeledContent("Warteliste", value: "\(event.waiting)")
                }
            }

            participantsSection(event)

            if event.canEdit && event.isOpen {
                Section {
                    Button("Termin bearbeiten", systemImage: "pencil") { showEdit = true }
                        .accessibilityIdentifier("event.edit")
                    Button(event.series == nil ? "Termin absagen" : "Nur diesen Termin absagen",
                           systemImage: "xmark.circle", role: .destructive) {
                        cancelReason = ""
                        confirmCancel = true
                    }
                    .accessibilityIdentifier("event.cancel")
                } header: {
                    Text("Dein Termin")
                } footer: {
                    Text("Wer zugesagt hat oder wartet, bekommt bei einer neuen Zeit oder einer Absage eine Nachricht.")
                }
            }

            // Auch an einem einzeln abgesagten Termin laesst sich die Serie steuern
            if event.canEdit, let series = event.series, !event.ended {
                Section {
                    if series.isActive {
                        Button("Serie beenden", systemImage: "stop.circle", role: .destructive) {
                            confirmEndSeries = true
                        }
                        .accessibilityIdentifier("event.endSeries")
                    } else if series.isPaused {
                        Button("Serie wieder starten", systemImage: "play.circle") {
                            Task { if await model.series("resume") { session.didChange() } }
                        }
                        .accessibilityIdentifier("event.resumeSeries")
                    } else {
                        Text("Die Serie ist beendet.").foregroundStyle(.secondary)
                            .accessibilityIdentifier("event.seriesEnded")
                    }
                } header: {
                    Text("Serie")
                } footer: {
                    Text(series.isPaused
                         ? "Zweimal hintereinander hat niemand zugesagt, deshalb entstehen keine neuen Termine mehr."
                         : "Es stehen immer die nächsten zwei Termine fest. Beenden sagt alle künftigen ab.")
                }
            }
        }
        .refreshable { await model.load() }
        .safeAreaInset(edge: .bottom) { actionBar(event) }
        .confirmationDialog("Wirklich absagen?", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button(event.isWaiting ? "Von der Warteliste gehen" : "Absagen", role: .destructive) {
                Task { if await model.leave() { session.didChange() } }
            }
            .accessibilityIdentifier("event.confirmLeave")
        } message: {
            Text(event.isWaiting
                 ? "Dein Platz auf der Warteliste geht dann an den Nächsten."
                 : "Wer auf der Warteliste steht, rückt dann automatisch nach.")
        }
        .confirmationDialog("Serie beenden?", isPresented: $confirmEndSeries, titleVisibility: .visible) {
            Button("Serie beenden", role: .destructive) {
                Task { if await model.series("end") { session.didChange() } }
            }
            .accessibilityIdentifier("event.confirmEndSeries")
        } message: {
            Text("Es entstehen keine neuen Termine mehr. Alle künftigen werden abgesagt, wer zugesagt hat, bekommt eine Nachricht.")
        }
        .sheet(isPresented: $showCalendar) {
            CalendarSheet(event: event).ignoresSafeArea()
        }
        .sheet(item: $poster) { PosterSheet(poster: $0) }
        .alert("Termin absagen?", isPresented: $confirmCancel) {
            TextField("Grund (freiwillig)", text: $cancelReason)
            Button("Absagen", role: .destructive) {
                Task { if await model.cancel(reason: cancelReason) { session.didChange() } }
            }
            Button("Zurück", role: .cancel) {}
        } message: {
            Text("Alle, die zugesagt haben oder warten, bekommen eine Nachricht. Der Termin bleibt als abgesagt sichtbar.")
        }
    }

    /// Gruppenchat (E21): fuer alle, die zusagen, bei Serien ueber alle Wochen
    private func chatSection(_ event: EventDetail, _ chat: EventDetail.Chat) -> some View {
        Section {
            if chat.member {
                NavigationLink(value: Route.chat(eventID: event.id)) {
                    HStack {
                        Label("Gruppenchat", systemImage: "bubble.left.and.bubble.right")
                        Spacer()
                        if chat.unread > 0 {
                            Text("\(chat.unread) neu")
                                .font(.caption.bold())
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .foregroundStyle(.white)
                                .background(.orange, in: Capsule())
                                .accessibilityIdentifier("event.chatUnread")
                        } else if chat.count > 0 {
                            Text("\(chat.count)").foregroundStyle(.secondary)
                        }
                    }
                }
                .accessibilityIdentifier("event.chat")
            } else {
                Label("Gruppenchat", systemImage: "bubble.left.and.bubble.right")
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("event.chatLocked")
            }
        } footer: {
            if chat.member {
                Text(chat.series ? "Ein Chat für alle, die bei der Serie zusagen, über alle Wochen." : "Für alle, die zusagen.")
            } else {
                Text(chat.count == 0
                     ? "Wer zusagt, liest und schreibt mit."
                     : "\(chat.count == 1 ? "Eine Nachricht" : "\(chat.count) Nachrichten"). Wer zusagt, liest und schreibt mit.")
            }
        }
    }

    @ViewBuilder
    private func participantsSection(_ event: EventDetail) -> some View {
        if event.signedIn {
            let going = event.participants.filter { !$0.isWaiting }
            let waiting = event.participants.filter(\.isWaiting)
            Section("Wer dabei ist") {
                if going.isEmpty {
                    Text("Noch niemand.").foregroundStyle(.secondary)
                }
                ForEach(going) { participantRow($0) }
            }
            if !waiting.isEmpty {
                Section("Warteliste") {
                    ForEach(waiting) { participantRow($0) }
                }
            }
        } else if !event.isCancelled {
            Section {
                Text("Wer dabei ist, siehst du nach der Anmeldung.")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func participantRow(_ person: Participant) -> some View {
        let isMe = person.id == session.me?.id
        let row = VStack(alignment: .leading, spacing: 2) {
            Text(isMe ? "\(person.name) (du)" : person.name)
            if let message = person.message {
                Text(message).font(.footnote).foregroundStyle(.secondary)
            }
        }
        return Group {
            if isMe {
                row
            } else {
                // Zur Person, dort Folgen (E6)
                NavigationLink(value: Route.person(id: person.id, name: person.name)) { row }
            }
        }
        .contextMenu {
            if !isMe {
                Button("\(person.name) melden", systemImage: "flag") {
                    report = .user(id: person.id, name: person.name)
                }
            }
        }
    }

    // MARK: Leiste unten

    @ViewBuilder
    private func actionBar(_ event: EventDetail) -> some View {
        if !event.isCancelled {
            VStack(spacing: 8) {
                if let error = model.actionError {
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                        .accessibilityIdentifier("event.actionError")
                }
                actionContent(event)
            }
            .padding(.horizontal)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
            .background(.bar)
        }
    }

    @ViewBuilder
    private func actionContent(_ event: EventDetail) -> some View {
        if event.ended {
            Text("Dieser Termin ist vorbei.")
                .foregroundStyle(.secondary)
        } else if event.isGoing {
            HStack {
                Label(event.canEdit ? "Dein Termin, du bist dabei" : "Du bist dabei", systemImage: "checkmark.circle.fill")
                    .font(.headline)
                    .foregroundStyle(.green)
                    .accessibilityIdentifier("event.going.me")
                Spacer()
                if !event.canEdit {
                    Button("Absagen") { confirmLeave = true }
                        .buttonStyle(.bordered)
                        .disabled(model.busy)
                        .accessibilityIdentifier("event.leave")
                }
            }
        } else if event.isWaiting {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Label(waitingTitle(event), systemImage: "hourglass")
                        .font(.headline)
                        .foregroundStyle(.orange)
                        .accessibilityIdentifier("event.waiting.me")
                    Spacer()
                    Button("Verlassen") { confirmLeave = true }
                        .buttonStyle(.bordered)
                        .disabled(model.busy)
                        .accessibilityIdentifier("event.leave")
                }
                Text("Der Termin ist voll. Sagt jemand ab, rückst du automatisch nach und bekommst eine Nachricht.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        } else if let problem = event.audienceProblem {
            // Passt nicht zur Zielgruppe oder es fehlt etwas im Profil (E24)
            Label(problem, systemImage: "person.crop.circle.badge.exclamationmark")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.leading)
                .accessibilityIdentifier("event.audienceProblem")
        } else {
            VStack(spacing: 6) {
                Button {
                    Task { await join() }
                } label: {
                    HStack {
                        Spacer()
                        Text(event.isFull ? "Auf die Warteliste" : "Zusagen").font(.headline)
                        if model.busy { ProgressView().padding(.leading, 8) }
                        Spacer()
                    }
                    .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .disabled(model.busy)
                .accessibilityIdentifier("event.join")

                if event.isFull {
                    Text("Der Termin ist voll. Du rückst automatisch nach, wenn jemand absagt.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
            }
        }
    }

    private func waitingTitle(_ event: EventDetail) -> String {
        if let position = event.waitingPosition(of: session.me?.id) {
            return "Warteliste, Platz \(position)"
        }
        return "Du stehst auf der Warteliste"
    }

    private func join() async {
        guard session.isSignedIn else {
            showLogin = true
            return
        }
        if await model.join() { session.didChange() }
    }
}

/// Oberer Teil der Terminseite.
private struct EventInfoSection: View {
    let event: EventDetail

    var body: some View {
        Section {
            if event.isCancelled {
                VStack(alignment: .leading, spacing: 4) {
                    Label("Abgesagt", systemImage: "xmark.circle.fill")
                        .font(.headline).foregroundStyle(.red)
                        .accessibilityIdentifier("event.cancelled")
                    if let reason = event.cancelReason { Text(reason) }
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(event.title).font(.title2.bold())
                    .accessibilityIdentifier("event.title")
                if event.title != event.activityLabel {
                    Text(event.activityLabel).foregroundStyle(.secondary)
                }
            }
            Label {
                VStack(alignment: .leading) {
                    Text(EventTime.day(event.startsAt))
                    Text(EventTime.range(event.startsAt, event.endsAt))
                        .foregroundStyle(.secondary)
                }
            } icon: {
                Image(systemName: "calendar")
            }
            if let series = event.series, series.isActive {
                Label(series.label, systemImage: "repeat")
                    .accessibilityIdentifier("event.series")
            }
            if event.isLinkOnly {
                Label("Nur mit Einladungslink, nicht auf der Karte", systemImage: "lock")
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("event.linkOnly")
            }
            // Zielgruppe (E24)
            if let audience = event.audience {
                Label(audience.label, systemImage: "person.2.badge.key")
                    .accessibilityIdentifier("event.audience")
            }
            if event.place.meetpoint == true {
                // Ein Treffpunkt hat keine eigene Ortsseite mit Ausstattung
                Label(event.place.name, systemImage: "mappin")
            } else {
                NavigationLink(value: Route.place(id: event.place.id, name: event.place.name)) {
                    Label(event.place.name, systemImage: "mappin.and.ellipse")
                }
            }
            RouteButton(name: event.place.name, lat: event.place.lat, lon: event.place.lon)
            if let description = event.description {
                Text(description)
            }
            if let creatorID = event.creator.id {
                NavigationLink(value: Route.person(id: creatorID, name: event.creator.name)) {
                    Label("Angelegt von \(event.creator.name)", systemImage: "person")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .accessibilityIdentifier("event.creator")
            } else {
                Label("Angelegt von \(event.creator.name)", systemImage: "person")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

/// Nach dem Termin: wer war wirklich da? Nur fuer die Person, die ihn
/// angelegt hat (E22). Daraus entstehen bestaetigte Treffen im Profil.
private struct AttendanceSection: View {
    let event: EventDetail
    let confirmed: Bool
    let myID: String?
    let model: EventModel
    @Environment(Session.self) private var session
    @State private var present: Set<String>

    init(event: EventDetail, confirmed: Bool, myID: String?, model: EventModel) {
        self.event = event
        self.confirmed = confirmed
        self.myID = myID
        self.model = model
        // Vorgabe: alle, die zugesagt haben, ausser schon als nicht da bestaetigt
        let others = event.participants.filter { !$0.isWaiting && $0.id != myID }
        _present = State(initialValue: Set(others.filter { $0.attended != false }.map(\.id)))
    }

    private var others: [Participant] {
        event.participants.filter { !$0.isWaiting && $0.id != myID }
    }

    var body: some View {
        if !others.isEmpty {
            Section {
                ForEach(others) { person in
                    Toggle(person.name, isOn: Binding(
                        get: { present.contains(person.id) },
                        set: { on in if on { present.insert(person.id) } else { present.remove(person.id) } }
                    ))
                    .accessibilityIdentifier("attendance.\(person.name)")
                }
                Button(confirmed ? "Änderung speichern" : "Bestätigen") {
                    Task { if await model.confirmAttendance(present: Array(present)) { session.didChange() } }
                }
                .disabled(model.busy)
                .accessibilityIdentifier("attendance.save")
            } header: {
                Text("Wer war da?")
            } footer: {
                Text(confirmed
                     ? "Bestätigt. Du kannst es bis 30 Tage nach dem Termin noch ändern."
                     : "Bestätige, wer gekommen ist. Daraus entstehen bestätigte Treffen und die Zuverlässigkeit im Profil.")
                    .accessibilityIdentifier(confirmed ? "attendance.confirmed" : "attendance.hint")
            }
        }
    }
}

/// Nach dem Termin: Abzeichen fuer die anderen, nur positiv (E22).
private struct KudosSection: View {
    let event: EventDetail
    let model: EventModel

    var body: some View {
        Section {
            ForEach(event.participants.filter { $0.canKudos == true }) { person in
                VStack(alignment: .leading, spacing: 8) {
                    Text(person.name)
                    HStack(spacing: 6) {
                        ForEach(KudosKind.allCases) { kind in
                            chip(kind, for: person)
                        }
                    }
                }
                .padding(.vertical, 2)
            }
        } header: {
            Text("Daumen hoch")
        } footer: {
            Text("Nur positiv. Im Profil der Person steht es als Zahl, nicht von wem. War etwas nicht in Ordnung, lange auf den Namen drücken und melden.")
        }
    }

    private func chip(_ kind: KudosKind, for person: Participant) -> some View {
        let given = Set(person.myKudos ?? [])
        let on = given.contains(kind.rawValue)
        return Button {
            var kinds = given
            if on { kinds.remove(kind.rawValue) } else { kinds.insert(kind.rawValue) }
            let chosen = KudosKind.allCases.filter { kinds.contains($0.rawValue) }
            Task { await model.setKudos(for: person.id, kinds: chosen) }
        } label: {
            HStack(spacing: 3) {
                if on { Image(systemName: "checkmark") }
                Text(kind.label)
            }
            .font(.caption.bold())
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
                .foregroundStyle(on ? Color.white : Color.primary)
                .background(on ? Color.orange : Color(.secondarySystemBackground), in: Capsule())
        }
        .buttonStyle(.borderless)
        .disabled(model.busy)
        .accessibilityValue(on ? "vergeben" : "")
        .accessibilityIdentifier("kudos.\(person.name).\(kind.rawValue)")
    }
}

