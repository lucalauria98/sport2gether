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
            Button("Abmelden") { Task { await session.signOut() } }
                .accessibilityIdentifier("profile.signOut")
        } footer: {
            Text("Andere sehen nur deinen Namen, nie deine E-Mail-Adresse.")
        }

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
