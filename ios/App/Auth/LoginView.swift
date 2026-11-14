import SwiftUI

/// Anmeldung als Blatt: E-Mail, dann der Code aus der Mail, bei neuen Konten
/// noch der Name. Ohne Passwort.
struct LoginView: View {
    enum Step { case email, code, name }

    /// Warum angemeldet werden muss, steht oben.
    let reason: String

    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    @State private var step = Step.email
    @State private var email = ""
    @State private var code = ""
    @State private var name = ""
    @State private var devCode: String?
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            Form {
                switch step {
                case .email: emailStep
                case .code: codeStep
                case .name: nameStep
                }
                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                            .accessibilityIdentifier("login.error")
                    }
                }
            }
            .navigationTitle(step == .name ? "Dein Name" : "Anmelden")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(step == .name ? "Später" : "Abbrechen") { dismiss() }
                }
            }
            .disabled(busy)
            .onAppear { focused = true }
        }
        .interactiveDismissDisabled(busy)
    }

    // MARK: Schritte

    private var emailStep: some View {
        Section {
            TextField("E-Mail-Adresse", text: $email)
                .keyboardType(.emailAddress)
                .textContentType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.send)
                .focused($focused)
                .onSubmit { Task { await sendCode() } }
                .accessibilityIdentifier("login.email")

            Button {
                Task { await sendCode() }
            } label: {
                ProgressLabel("Code schicken", busy: busy)
            }
            .disabled(email.trimmingCharacters(in: .whitespaces).isEmpty)
            .accessibilityIdentifier("login.sendCode")
        } header: {
            Text(reason)
        } footer: {
            VStack(alignment: .leading, spacing: 8) {
                Text("Wir schicken dir einen Code per E-Mail. Ein Passwort brauchst du nicht.")
                Text(Self.legalNotice)
            }
        }
    }

    private var codeStep: some View {
        Group {
            Section {
                TextField("Code", text: $code)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .font(.title2.monospacedDigit())
                    .focused($focused)
                    .accessibilityIdentifier("login.code")
                    .onChange(of: code) { _, new in
                        let digits = String(new.filter(\.isNumber).prefix(6))
                        if digits != new { code = digits }
                        if digits.count == 6 { Task { await verify() } }
                    }

                Button {
                    Task { await verify() }
                } label: {
                    ProgressLabel("Anmelden", busy: busy)
                }
                .disabled(code.count != 6)
                .accessibilityIdentifier("login.verify")
            } header: {
                Text("Code aus der E-Mail")
            } footer: {
                Text("Wir haben ihn an \(email) geschickt. Er gilt 10 Minuten. Schau auch im Spam nach.")
            }

            if let devCode {
                Section {
                    HStack {
                        Text("Code: \(devCode)")
                            .monospacedDigit()
                            .accessibilityIdentifier("login.devCode")
                        Spacer()
                        Button("Einsetzen") { code = devCode }
                            .accessibilityIdentifier("login.useDevCode")
                    }
                } footer: {
                    Text("Nur in der Entwicklung: Der Server verschickt keine Mails und zeigt den Code hier.")
                }
            }

            Section {
                Button("Neuen Code schicken") { Task { await sendCode() } }
                Button("Andere E-Mail-Adresse") {
                    code = ""
                    error = nil
                    step = .email
                }
            }
        }
    }

    private var nameStep: some View {
        Section {
            TextField("Vorname oder Spitzname", text: $name)
                .textContentType(.givenName)
                .submitLabel(.done)
                .focused($focused)
                .onSubmit { Task { await saveName() } }
                .accessibilityIdentifier("login.name")

            Button {
                Task { await saveName() }
            } label: {
                ProgressLabel("Weiter", busy: busy)
            }
            .disabled(name.trimmingCharacters(in: .whitespaces).count < 2)
            .accessibilityIdentifier("login.saveName")
        } header: {
            Text("Wie sollen dich andere sehen?")
        } footer: {
            Text("Wer bei einem Termin dabei ist, sieht diesen Namen. Deine E-Mail-Adresse sieht niemand.")
        }
    }

    // MARK: Ablauf

    private func sendCode() async {
        let address = email.trimmingCharacters(in: .whitespaces)
        guard !address.isEmpty, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            devCode = try await session.requestCode(email: address)
            email = address
            error = nil
            code = ""
            step = .code
            focused = true
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func verify() async {
        guard code.count == 6, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let needsName = try await session.verify(email: email, code: code)
            error = nil
            if needsName {
                step = .name
                focused = true
            } else {
                dismiss()
            }
        } catch {
            self.error = error.localizedDescription
            code = ""
        }
    }

    private func saveName() async {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await session.rename(trimmed)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Hinweis mit Links auf die Rechtstexte der Webseite.
    static var legalNotice: AttributedString {
        let terms = AppConfig.webPage("nutzungsbedingungen").absoluteString
        let privacy = AppConfig.webPage("datenschutz").absoluteString
        let text = "Mit der Anmeldung akzeptierst du die [Nutzungsbedingungen](\(terms)) und die [Datenschutzerklärung](\(privacy))."
        return (try? AttributedString(markdown: text)) ?? AttributedString(text)
    }
}

/// Knopftext mit Drehrad, solange etwas laeuft.
struct ProgressLabel: View {
    let title: String
    let busy: Bool

    init(_ title: String, busy: Bool) {
        self.title = title
        self.busy = busy
    }

    var body: some View {
        HStack {
            Text(title)
            if busy {
                Spacer()
                ProgressView()
            }
        }
    }
}

/// Zeigt die Anmeldung, wenn noetig, und fuehrt danach die Aktion aus.
/// Die Aktion laeuft erst, wenn das Blatt ganz zu ist, damit sie selbst
/// wieder ein Blatt oeffnen darf.
struct LoginSheet: ViewModifier {
    @Environment(Session.self) private var session
    @Binding var isPresented: Bool
    let reason: String
    let onSignedIn: () -> Void

    func body(content: Content) -> some View {
        content.sheet(isPresented: $isPresented, onDismiss: {
            if session.isSignedIn { onSignedIn() }
        }) {
            LoginView(reason: reason)
        }
    }
}

extension View {
    func loginSheet(
        isPresented: Binding<Bool>,
        reason: String,
        onSignedIn: @escaping () -> Void = {}
    ) -> some View {
        modifier(LoginSheet(isPresented: isPresented, reason: reason, onSignedIn: onSignedIn))
    }
}
