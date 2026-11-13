import SwiftUI

/// Vorschau des Aushangs, darunter Drucken und Teilen als PDF.
struct PosterSheet: View {
    let poster: Poster
    @Environment(\.dismiss) private var dismiss
    @State private var pdf: URL?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    PosterPreview(poster: poster)
                        .accessibilityIdentifier("poster.preview")

                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(notes, id: \.self) { note in
                            Label(note, systemImage: "info.circle")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                        if let error {
                            Label(error, systemImage: "exclamationmark.triangle")
                                .font(.footnote).foregroundStyle(.red)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding()
            }
            .safeAreaInset(edge: .bottom) { actions }
            .navigationTitle("Aushang")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fertig") { dismiss() }
                        .accessibilityIdentifier("poster.done")
                }
            }
            .task {
                do {
                    pdf = try PosterPDF.write(poster)
                } catch {
                    self.error = error.localizedDescription
                }
            }
        }
    }

    private var notes: [String] {
        var notes = poster.notes
        #if DEBUG
        // Ausgedruckt nuetzt der Code erst mit der oeffentlichen Adresse
        if let host = poster.url.host(),
           host == "localhost" || host.hasSuffix(".local") || host.hasPrefix("192.168.") || host.hasPrefix("10.") {
            notes.append("Testversion: Der Code zeigt auf \(host) und klappt nur im selben WLAN.")
        }
        #endif
        return notes
    }

    private var actions: some View {
        HStack(spacing: 12) {
            Button {
                if let pdf { PosterPDF.print(pdf, jobName: poster.fileName) }
            } label: {
                Label("Drucken", systemImage: "printer")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("poster.print")

            if let pdf {
                ShareLink(item: pdf) {
                    Label("Als PDF", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("poster.share")
            }
        }
        .controlSize(.large)
        .disabled(pdf == nil)
        .padding()
        .background(.bar)
    }
}

/// Das A4-Blatt, verkleinert auf die Breite des Fensters.
private struct PosterPreview: View {
    let poster: Poster

    var body: some View {
        let ratio = PosterPage.size.height / PosterPage.size.width
        GeometryReader { geo in
            let scale = geo.size.width / PosterPage.size.width
            PosterPage(poster: poster)
                .scaleEffect(scale, anchor: .topLeading)
                .frame(width: geo.size.width, height: geo.size.width * ratio, alignment: .topLeading)
        }
        .aspectRatio(1 / ratio, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 4))
        .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Vorschau: \(poster.headline)")
    }
}
