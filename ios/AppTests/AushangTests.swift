import CoreImage
import Foundation
import Testing
import UIKit
@testable import App

/// Aushang mit QR-Code (KONZEPT E17): Code, Inhalt, PDF.
@MainActor
struct AushangTests {
    static func event(series: String? = nil, visibility: String = "public", sharePath: String? = "/events/e1",
                      customTitle: String? = "5 gegen 5, wir brauchen noch Leute") throws -> EventDetail {
        let title = customTitle.map { "\"\($0)\"" } ?? "null"
        let path = sharePath.map { "\"\($0)\"" } ?? "null"
        let json = """
        {"id":"e1","title":"x","custom_title":\(title),"activity":"Fußball","activity_label":"Fußball",
         "starts_at":"2026-11-17T17:00:00Z","duration_min":90,"description":"Halle 2, bringt Hallenschuhe mit.",
         "place":{"id":"p1","name":"Sporthalle Ohligs","lat":51.1,"lon":7.0},"creator":{"name":"Mira"},
         "going":1,"max_participants":10,"min_participants":null,"waiting":0,
         "status":"active","cancel_reason":null,"ended":false,"signed_in":true,
         "series":\(series ?? "null"),"visibility":"\(visibility)","share_path":\(path),
         "my_status":"in","can_edit":true,"participants":[]}
        """
        return try APIClient.decoder.decode(EventDetail.self, from: Data(json.utf8))
    }

    static let weekly = #"{"id":"s1","interval_weeks":2,"status":"active","label":"Jeden zweiten Dienstag um 18:00","share_path":"/serie/s1"}"#

    // MARK: Code

    @Test func codeHatDieSuchmusterInDreiEcken() throws {
        let matrix = try #require(QRMatrix("https://example.org/serie/0b8f2c1e-7d1a-4c5e-9a3b-2f6d8e4c1a7b"))
        #expect(matrix.size >= 21)
        #expect((matrix.size - 17) % 4 == 0, "Keine gueltige QR-Groesse: \(matrix.size)")
        let far = matrix.size - 7
        #expect(Self.isFinder(matrix, 0, 0))
        #expect(Self.isFinder(matrix, far, 0), "Oben rechts fehlt, Code gespiegelt?")
        #expect(Self.isFinder(matrix, 0, far))
        #expect(!Self.isFinder(matrix, far, far))
    }

    /// Das ganze Blatt als PDF, wieder eingelesen: der Code fuehrt zur Adresse.
    @Test func codeAufDemBlattLaesstSichLesen() throws {
        let poster = try #require(Poster(event: Self.event(series: Self.weekly)))
        let pdf = try PosterPDF.write(poster, to: Self.folder())
        let document = try #require(CGPDFDocument(pdf as CFURL))
        #expect(document.numberOfPages == 1)
        let page = try #require(document.page(at: 1))
        let box = page.getBoxRect(.mediaBox)
        #expect(box.size == PosterPage.size, "Kein A4")

        // Seite als Bild, dann wie eine Kamera nach dem Code suchen
        let image = UIGraphicsImageRenderer(size: box.size, format: {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 2
            return format
        }()).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: box.size))
            context.cgContext.translateBy(x: 0, y: box.height)
            context.cgContext.scaleBy(x: 1, y: -1)
            context.cgContext.drawPDFPage(page)
        }
        let detector = try #require(CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                                               options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]))
        let found = detector.features(in: try #require(CIImage(image: image)))
            .compactMap { ($0 as? CIQRCodeFeature)?.messageString }
        #expect(found == [AppConfig.webPage("serie/s1").absoluteString])
    }

    // MARK: Inhalt

    @Test func serieZeigtAufIhreFesteAdresse() throws {
        let poster = try #require(Poster(event: Self.event(series: Self.weekly)))
        #expect(poster.url == AppConfig.webPage("serie/s1"))
        #expect(poster.kicker == "Fußball")
        #expect(poster.headline == "5 gegen 5, wir brauchen noch Leute")
        #expect(poster.when.first == "Jeden zweiten Dienstag")
        #expect(poster.when.count == 3)
        #expect(poster.place == "Sporthalle Ohligs")
        #expect(poster.details == "Halle 2, bringt Hallenschuhe mit.")
        #expect(poster.notes.contains { $0.contains("nächsten Termin der Serie") })
        #expect(poster.notes.last == Poster.permissionNote)
    }

    @Test func serieAnMehrerenTagen() throws {
        let days = Self.weekly.replacingOccurrences(
            of: #""share_path":"/serie/s1"}"#,
            with: #""share_path":"/serie/s1","days_label":"Alle zwei Wochen Montag und Dienstag","weekdays":[1,2]}"#)
        let event = try Self.event(series: days)
        #expect(event.series?.weekdays == [1, 2])
        let poster = try #require(Poster(event: event))
        #expect(poster.when.first == "Alle zwei Wochen Montag und Dienstag")
    }

    @Test func pausierteSerieZeigtAufDenTermin() throws {
        let paused = Self.weekly.replacingOccurrences(of: "\"active\"", with: "\"paused\"")
        let poster = try #require(Poster(event: Self.event(series: paused, customTitle: nil)))
        #expect(poster.url == AppConfig.webPage("events/e1"))
        #expect(poster.kicker == nil)
        #expect(poster.headline == "Fußball")
        #expect(poster.when.count == 2)
        #expect(poster.notes.first?.contains("veraltet") == true)
    }

    @Test func nurMitLinkFuehrtZumGeheimenLink() throws {
        let poster = try #require(Poster(event: Self.event(visibility: "link", sharePath: "/e/geheim")))
        #expect(poster.url == AppConfig.webPage("e/geheim"))
        #expect(poster.notes.contains { $0.contains("nur mit Link") })
    }

    @Test func ohneAdresseKeinAushang() throws {
        #expect(Poster(event: try Self.event(sharePath: nil)) == nil)
    }

    @Test func ortBekommtEinenAushangTreffpunktNicht() throws {
        func place(meetpoint: Bool) throws -> PlaceDetail {
            let json = """
            {"id":"p1","name":"Bolzplatz Weyer","lat":51.1,"lon":7.0,"street":"Weyerstraße",
             "description":null,"features":[{"key":"soccer","label":"Fußball"},{"key":"basketball","label":"Basketball"}],
             "access":{"key":"public","label":"Öffentlich"},"is_paid":false,"meetpoint":\(meetpoint),"events":[]}
            """
            return try APIClient.decoder.decode(PlaceDetail.self, from: Data(json.utf8))
        }
        let poster = try #require(Poster(place: try place(meetpoint: false)))
        #expect(poster.url == AppConfig.webPage("orte/p1"))
        #expect(poster.kicker == "Fußball · Basketball")
        #expect(poster.headline == "Bolzplatz Weyer")
        #expect(Poster(place: try place(meetpoint: true)) == nil)
    }

    @Test func dateinameOhneSchraegstrich() throws {
        var poster = try #require(Poster(event: Self.event(customTitle: "Lauf 5/10 km: los?")))
        #expect(poster.pdfName == "Aushang Lauf 5-10 km- los-.pdf")
        poster.url = URL(string: "https://example.org/serie/s1")!
        #expect(poster.displayURL == "example.org/serie/s1")
    }

    // MARK: Hilfen

    /// 7x7: aussen dunkel, dann ein heller Ring, innen 3x3 dunkel
    static func isFinder(_ m: QRMatrix, _ ox: Int, _ oy: Int) -> Bool {
        for y in 0..<7 {
            for x in 0..<7 {
                let ring = min(x, y, 6 - x, 6 - y)
                if m.isDark(x: ox + x, y: oy + y) != (ring != 1) { return false }
            }
        }
        return true
    }

    static func folder() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appending(path: "aushang-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
}
