import SwiftUI

/// Tab "Neu": Termin anlegen. Das Formular kommt mit Scheibe 3,
/// bis dahin erklaert der Tab den Weg und fuehrt zur Karte.
struct CreateView: View {
    let showMap: () -> Void

    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                Image(systemName: "figure.run.circle.fill")
                    .font(.system(size: 72))
                    .foregroundStyle(.orange)

                VStack(spacing: 8) {
                    Text("Termin anlegen").font(.title2.bold())
                    Text("Such dir auf der Karte einen Sportplatz aus und leg dort einen Termin an. Andere sehen ihn und können zusagen.")
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)
                }

                Button(action: showMap) {
                    Label("Ort auf der Karte wählen", systemImage: "map")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)

                Text("Das Formular zum Anlegen kommt in der nächsten Version.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .padding(24)
            .navigationTitle("Neu")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}
