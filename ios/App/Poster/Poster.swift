import SwiftUI
import UIKit

/// Was auf einem Aushang steht (KONZEPT E17): ein A4-Blatt mit QR-Code, etwa
/// fuer das schwarze Brett im Fitnessstudio. Der Code fuehrt auf die Webseite,
/// die ohne Anmeldung zeigt, worum es geht.
struct Poster: Equatable, Identifiable {
    /// Kleine Zeile ueber der Ueberschrift, etwa die Sportart
    var kicker: String?
    var headline: String
    /// Wann, eine Zeile je Eintrag
    var when: [String] = []
    var place: String?
    var details: String?
    var callToAction: String
    var url: URL
    /// Ohne Endung, wird zu "Aushang ….pdf"
    var fileName: String
    /// Hinweise im Fenster, nicht auf dem Blatt
    var notes: [String] = []

    var id: String { url.absoluteString }
}

extension Poster {
    /// Steht ueberall dabei: aushaengen nicht ohne zu fragen (KONZEPT E17).
    static let permissionNote =
        "Frag vorher, ob du aushängen darfst. An Zäunen und Laternen braucht es je nach Stadt eine Genehmigung."

    /// Aushang zu einem Termin. Bei einer laufenden Serie zeigt der Code auf
    /// ihre feste Adresse, die immer zum naechsten Termin fuehrt.
    init?(event: EventDetail) {
        let series = event.series.flatMap { $0.isActive ? $0 : nil }
        guard let url = series?.sharePath.map(AppConfig.webPage(path:)) ?? event.shareURL else { return nil }

        let custom = event.customTitle?.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasCustom = custom.map { !$0.isEmpty && $0 != event.activityLabel } ?? false
        kicker = hasCustom ? event.activityLabel : nil
        headline = hasCustom ? custom! : event.activityLabel

        let time = EventTime.range(event.startsAt, event.endsAt)
        if let series {
            let weekday = event.startsAt.formatted(.dateTime.weekday(.wide))
            when = [
                series.daysLabel ?? ((series.intervalWeeks == 2 ? "Jeden zweiten " : "Jeden ") + weekday),
                time,
                "ab \(event.startsAt.formatted(.dateTime.day().month(.wide)))",
            ]
        } else {
            when = [EventTime.day(event.startsAt), time]
        }
        // Zielgruppe gehoert sichtbar aufs Blatt (E24)
        if let audience = event.audience { when.append(audience.label) }
        place = event.place.name
        details = event.description.flatMap(Self.shortened)
        callToAction = "Code scannen und zusagen"
        self.url = url
        fileName = "Aushang \(headline)"

        notes.append(series != nil
            ? "Der Code führt immer zum nächsten Termin der Serie. Der Aushang bleibt gültig, solange die Serie läuft."
            : "Der Code führt zu diesem einen Termin. Danach ist der Aushang veraltet.")
        if event.isLinkOnly {
            notes.append("Der Termin ist nur mit Link sichtbar. Wer den Aushang sieht, kommt über den Code trotzdem hinein.")
        }
        notes.append(Self.permissionNote)
    }

    /// Aushang an einem Platz: zeigt alles, was dort ansteht.
    init?(place: PlaceDetail) {
        guard place.meetpoint != true else { return nil }
        let sports = place.features.prefix(3).map(\.label)
        kicker = sports.isEmpty ? nil : sports.joined(separator: " · ")
        headline = place.name
        self.place = place.street
        details = "Wer spielt hier wann? Termine ansehen, zusagen oder selbst einen anlegen."
        callToAction = "Code scannen und mitspielen"
        url = AppConfig.webPage("orte/\(place.id)")
        fileName = "Aushang \(place.name)"
        notes = [
            "Der Code führt zur Seite dieses Platzes mit allen kommenden Terminen. Er bleibt immer gültig.",
            Self.permissionNote,
        ]
    }

    /// Lange Beschreibungen passen nicht aufs Blatt
    private static func shortened(_ text: String) -> String? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        guard trimmed.count > 280 else { return trimmed }
        return String(trimmed.prefix(279)).trimmingCharacters(in: .whitespaces) + "…"
    }

    /// Adresse ohne https:// fuer die kleine Zeile unter dem Code
    var displayURL: String {
        let text = url.absoluteString
        guard let range = text.range(of: "://") else { return text }
        return String(text[range.upperBound...])
    }

    /// Dateiname ohne Zeichen, die Dateisysteme nicht moegen
    var pdfName: String {
        let bad = CharacterSet(charactersIn: "/\\:?%*|\"<>")
        let clean = fileName.components(separatedBy: bad).joined(separator: "-")
        return String(clean.prefix(80)) + ".pdf"
    }
}

/// Das Blatt selbst, A4 hochkant. Schwarz auf weiss, damit es auch auf einem
/// Schwarzweissdrucker gut aussieht. Feste Schriftgroessen, damit es immer
/// gleich aussieht, egal wie gross die Schrift auf dem iPhone eingestellt ist.
struct PosterPage: View {
    /// A4 in Punkt (1/72 Zoll)
    static let size = CGSize(width: 595, height: 842)

    let poster: Poster
    let matrix: QRMatrix?

    init(poster: Poster) {
        self.poster = poster
        matrix = QRMatrix(poster.url.absoluteString)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                if let kicker = poster.kicker {
                    Text(kicker.uppercased())
                        .font(.system(size: 18, weight: .bold))
                        .tracking(1.5)
                        .foregroundStyle(Color(white: 0.35))
                }
                Text(poster.headline)
                    .font(.system(size: 46, weight: .heavy))
                    .lineLimit(3)
                    .minimumScaleFactor(0.5)
            }

            Rectangle().fill(Color.black).frame(height: 5).padding(.vertical, 22)

            VStack(alignment: .leading, spacing: 4) {
                ForEach(poster.when, id: \.self) { line in
                    Text(line).font(.system(size: 24, weight: .semibold))
                }
                if let place = poster.place {
                    Label(place, systemImage: "mappin.and.ellipse")
                        .font(.system(size: 22))
                        .padding(.top, poster.when.isEmpty ? 0 : 10)
                }
            }
            .lineLimit(2)
            .minimumScaleFactor(0.7)

            if let details = poster.details {
                Text(details)
                    .font(.system(size: 15))
                    .lineLimit(5)
                    .foregroundStyle(Color(white: 0.2))
                    .padding(.top, 18)
            }

            Spacer(minLength: 16)

            VStack(spacing: 10) {
                if let matrix {
                    // Ohne Zeitangaben (Ort) ist Platz fuer einen groesseren Code
                    let side: CGFloat = poster.when.isEmpty ? 340 : 270
                    QRCodeView(matrix: matrix)
                        .frame(width: side, height: side)
                }
                Text(poster.callToAction)
                    .font(.system(size: 24, weight: .bold))
                Text(poster.displayURL)
                    .font(.system(size: 9, design: .monospaced))
                    .foregroundStyle(Color(white: 0.4))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            .frame(maxWidth: .infinity)

            Spacer(minLength: 16)

            HStack(spacing: 6) {
                Text(AppConfig.displayName).font(.system(size: 15, weight: .bold))
                Text("·")
                Text("Gemeinsam Sport machen, in deiner Nähe").font(.system(size: 13))
            }
            .foregroundStyle(Color(white: 0.3))
            .frame(maxWidth: .infinity)
        }
        .foregroundStyle(Color.black)
        .padding(48)
        .frame(width: Self.size.width, height: Self.size.height, alignment: .topLeading)
        .background(Color.white)
        .environment(\.colorScheme, .light)
        .environment(\.dynamicTypeSize, .large)
    }
}

enum PosterError: LocalizedError {
    case pdf

    var errorDescription: String? { "Das PDF ließ sich nicht erstellen." }
}

@MainActor
enum PosterPDF {
    /// Schreibt das Blatt als einseitiges PDF in den temporaeren Ordner.
    /// Text und Code bleiben Vektoren, das druckt in jeder Groesse scharf.
    static func write(_ poster: Poster, to directory: URL = FileManager.default.temporaryDirectory) throws -> URL {
        let url = directory.appending(path: poster.pdfName)
        let renderer = ImageRenderer(content: PosterPage(poster: poster))
        renderer.proposedSize = ProposedViewSize(PosterPage.size)

        var box = CGRect(origin: .zero, size: PosterPage.size)
        let info = [
            kCGPDFContextTitle as String: poster.headline,
            kCGPDFContextCreator as String: AppConfig.displayName,
        ] as CFDictionary
        guard let pdf = CGContext(url as CFURL, mediaBox: &box, info) else { throw PosterError.pdf }
        renderer.render { _, draw in
            pdf.beginPDFPage(nil)
            draw(pdf)
            pdf.endPDFPage()
        }
        pdf.closePDF()
        return url
    }

    /// Apples Druckfenster, AirPrint
    static func print(_ url: URL, jobName: String) {
        let info = UIPrintInfo.printInfo()
        info.outputType = .general
        info.jobName = jobName
        let controller = UIPrintInteractionController.shared
        controller.printInfo = info
        controller.printingItem = url
        controller.present(animated: true)
    }
}
