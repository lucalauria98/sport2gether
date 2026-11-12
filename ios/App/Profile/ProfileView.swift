import SwiftUI

/// Tab "Profil". Anmelden kommt mit Scheibe 2, die Rechtstexte
/// sind schon da (Pflicht fuer den App Store).
struct ProfileView: View {
    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 16) {
                        Image(systemName: "person.crop.circle.fill")
                            .font(.system(size: 56))
                            .foregroundStyle(.gray.opacity(0.5))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Nicht angemeldet").font(.headline)
                            Text("Melde dich an, um bei Terminen zuzusagen.")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 8)

                    Button("Anmelden") {}
                        .disabled(true)
                    Text("Anmelden per Code kommt in der nächsten Version.")
                        .font(.footnote).foregroundStyle(.secondary)
                }

                Section("Rechtliches") {
                    Link("Impressum", destination: Self.page("impressum"))
                    Link("Datenschutz", destination: Self.page("datenschutz"))
                    Link("Nutzungsbedingungen", destination: Self.page("nutzungsbedingungen"))
                }

                Section("App") {
                    LabeledContent("Version", value: Self.version)
                }
            }
            .navigationTitle("Profil")
        }
    }

    /// Die Rechtstexte liegen auf der Webseite, damit es nur eine Fassung gibt.
    static func page(_ path: String) -> URL {
        AppConfig.apiBaseURL.appending(path: path)
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(short) (\(build))"
    }
}
