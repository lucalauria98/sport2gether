import SwiftUI

/// Tab "Profil": Konto, Rechtstexte, Version. Apple verlangt Konto loeschen
/// in der App und einen Link zur Datenschutzerklaerung.
struct ProfileView: View {
    @Environment(Session.self) private var session
    @Environment(AreaStore.self) private var areas
    @State private var showLogin = false
    @State private var confirmDelete = false
    @State private var deleting = false
    @State private var deleteError: String?
    @State private var deleted = false

    var body: some View {
        NavigationStack {
            List {
                if session.isSignedIn {
                    signedIn
                } else {
                    signedOut
                }

                Section("Deine Gegenden") {
                    NavigationLink {
                        AreasView()
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            ForEach(areas.areas) { area in
                                Text("**\(area.label)**, \(area.summary)").font(.subheadline)
                            }
                        }
                    }
                    .accessibilityIdentifier("profile.areas")
                }

                Section {
                    NavigationLink {
                        FeedbackView()
                    } label: {
                        Label("Ideen und Feedback", systemImage: "lightbulb")
                    }
                    .accessibilityIdentifier("profile.feedback")
                } footer: {
                    Text("Was fehlt dir, was nervt? Wir sammeln alles und schauen, was sich wiederholt.")
                }

                Section("Rechtliches") {
                    Link("Impressum", destination: AppConfig.webPage("impressum"))
                    Link("Datenschutz", destination: AppConfig.webPage("datenschutz"))
                    Link("Nutzungsbedingungen", destination: AppConfig.webPage("nutzungsbedingungen"))
                }

                Section("App") {
                    LabeledContent("Version", value: Self.version)
                }
            }
            .navigationTitle("Profil")
            .appDestinations()
            .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um zuzusagen und Termine anzulegen.")
            .confirmationDialog("Konto wirklich löschen?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Konto endgültig löschen", role: .destructive) {
                    Task { await deleteAccount() }
                }
                .accessibilityIdentifier("profile.confirmDelete")
            } message: {
                Text("Deine künftigen Termine werden abgesagt und alle, die zugesagt haben, bekommen eine Nachricht. Deine Zusagen werden zurückgezogen. Das lässt sich nicht rückgängig machen.")
            }
            .alert("Dein Konto ist gelöscht.", isPresented: $deleted) {
                Button("OK", role: .cancel) {}
            } message: {
                Text("Du kannst die App weiter ohne Anmeldung nutzen.")
            }
        }
    }

    private var signedOut: some View {
        Section {
            HStack(spacing: 16) {
                Image(systemName: "person.crop.circle.fill")
                    .font(.system(size: 56))
                    .foregroundStyle(.gray.opacity(0.5))
                VStack(alignment: .leading, spacing: 4) {
                    Text("Nicht angemeldet").font(.headline)
                        .accessibilityIdentifier("profile.signedOut")
                    Text("Melde dich an, um bei Terminen zuzusagen und selbst welche anzulegen.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 8)

            Button("Anmelden") { showLogin = true }
                .accessibilityIdentifier("profile.signIn")
        }
    }

    @ViewBuilder
    private var signedIn: some View {
        Section {
            HStack(spacing: 16) {
                Image(systemName: "person.crop.circle.fill")
                    .font(.system(size: 56))
                    .foregroundStyle(.orange)
                VStack(alignment: .leading, spacing: 4) {
                    Text(session.me?.displayName ?? "Angemeldet").font(.headline)
                        .accessibilityIdentifier("profile.name")
                    if let email = session.me?.email {
                        Text(email).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
            }
            .padding(.vertical, 8)

            NavigationLink("Name ändern") { NameEditView() }
                .accessibilityIdentifier("profile.rename")
            NavigationLink {
                FollowListView()
            } label: {
                Label("Leute, denen du folgst", systemImage: "person.2")
            }
            .accessibilityIdentifier("profile.follows")
            Button("Abmelden") { Task { await session.signOut() } }
                .accessibilityIdentifier("profile.signOut")
        } footer: {
            Text("Andere sehen nur deinen Namen, nie deine E-Mail-Adresse.")
        }

        AboutYouSection()

        Section {
            Button(role: .destructive) {
                deleteError = nil
                confirmDelete = true
            } label: {
                ProgressLabel("Konto löschen", busy: deleting)
            }
            .disabled(deleting)
            .accessibilityIdentifier("profile.delete")
            if let deleteError {
                Text(deleteError).foregroundStyle(.red)
            }
        } footer: {
            Text("Deine Daten herunterladen kannst du auf der Webseite unter Profil.")
        }
    }

    private func deleteAccount() async {
        deleting = true
        defer { deleting = false }
        do {
            try await session.deleteAccount()
            deleted = true
        } catch {
            deleteError = error.localizedDescription
        }
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(short) (\(build))"
    }
}

/// Nur der Anzeigename. Ein Profil mit Sportarten gibt es in der App nicht.
struct NameEditView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        Form {
            Section {
                TextField("Name", text: $name)
                    .textContentType(.givenName)
                    .accessibilityIdentifier("rename.field")
            } footer: {
                if let error {
                    Text(error).foregroundStyle(.red)
                } else {
                    Text("Wer bei einem Termin dabei ist, sieht diesen Namen.")
                }
            }
        }
        .navigationTitle("Name ändern")
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Sichern") { Task { await save() } }
                    .disabled(busy)
                    .accessibilityIdentifier("rename.save")
            }
        }
        .onAppear { name = session.me?.displayName ?? "" }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        do {
            try await session.rename(name.trimmingCharacters(in: .whitespaces))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Ideen und Feedback schicken. Wird gesammelt und in Schueben ausgewertet,
/// nicht einzeln beantwortet. Geht auch ohne Anmeldung.
struct FeedbackView: View {
    var client: APIClient = .shared
    @State private var text = ""
    @State private var busy = false
    @State private var error: String?
    @State private var sent = false
    @FocusState private var focused: Bool

    var body: some View {
        Form {
            if sent {
                Section {
                    Label("Danke! Ist angekommen.", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                        .accessibilityIdentifier("feedback.sent")
                    Text("Wir lesen alles und schauen, was sich wiederholt. Daraus entsteht das nächste Update.")
                        .foregroundStyle(.secondary)
                    Button("Noch etwas schreiben") {
                        text = ""
                        sent = false
                        focused = true
                    }
                }
            } else {
                Section {
                    TextField("Ich fände gut, wenn …", text: $text, axis: .vertical)
                        .lineLimit(6...14)
                        .focused($focused)
                        .accessibilityIdentifier("feedback.text")
                } header: {
                    Text("Deine Idee oder Kritik")
                } footer: {
                    Text("Eine Idee pro Nachricht hilft beim Auswerten. Bitte keine persönlichen Daten anderer.")
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
        }
        .navigationTitle("Ideen und Feedback")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !sent {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Senden") { Task { await send() } }
                        .disabled(busy || text.trimmingCharacters(in: .whitespacesAndNewlines).count < 3)
                        .accessibilityIdentifier("feedback.send")
                }
            }
        }
        .onAppear { focused = true }
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            let body = ["text": text.trimmingCharacters(in: .whitespacesAndNewlines),
                        "app_version": ProfileView.version]
            let _: OKResponse = try await client.post("/api/v1/feedback", body: body)
            sent = true
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Geschlecht und Geburtsjahr, freiwillig (E24). Nur fuer Termine mit
/// Zielgruppe, etwa "Nur für Frauen, 25 bis 40 Jahre". Andere sehen es nicht.
private struct AboutYouSection: View {
    @Environment(Session.self) private var session
    @State private var gender: String?
    @State private var birthYear: Int?
    @State private var loaded = false
    @State private var error: String?

    private static let genders: [(key: String, label: String)] = [("female", "Frau"), ("male", "Mann"), ("diverse", "Divers")]
    private static var years: [Int] {
        let newest = Calendar.current.component(.year, from: .now) - 16
        return Array(stride(from: newest, through: 1920, by: -1))
    }

    var body: some View {
        Section {
            Picker("Geschlecht", selection: $gender) {
                Text("Keine Angabe").tag(String?.none)
                ForEach(Self.genders, id: \.key) { Text($0.label).tag(Optional($0.key)) }
            }
            .accessibilityIdentifier("profile.gender")
            Picker("Geburtsjahr", selection: $birthYear) {
                Text("Keine Angabe").tag(Int?.none)
                ForEach(Self.years, id: \.self) { Text(String($0)).tag(Optional($0)) }
            }
            .accessibilityIdentifier("profile.birthYear")
            if let error {
                Text(error).foregroundStyle(.red)
            }
        } header: {
            Text("Über dich")
        } footer: {
            Text("Freiwillig. Nur damit du bei Terminen mitmachen kannst, die für eine bestimmte Gruppe sind, etwa nur für Frauen oder ab 30. Andere sehen es nicht.")
        }
        // Sobald das Konto geladen ist, die gespeicherten Angaben zeigen
        .task(id: session.me?.id) {
            gender = session.me?.gender
            birthYear = session.me?.birthYear
            loaded = session.me != nil
        }
        .onChange(of: gender) { _, _ in save() }
        .onChange(of: birthYear) { _, _ in save() }
    }

    private func save() {
        guard loaded, gender != session.me?.gender || birthYear != session.me?.birthYear else { return }
        Task {
            do {
                try await session.updateFacts(gender: gender, birthYear: birthYear)
                error = nil
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
