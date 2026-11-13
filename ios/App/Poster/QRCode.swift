import CoreImage
import CoreImage.CIFilterBuiltins
import SwiftUI

/// Die Punkte eines QR-Codes, ohne Rand. Erzeugt mit Core Image, das in iOS
/// steckt, also ohne fremde Bibliothek.
struct QRMatrix: Equatable, Sendable {
    /// Kantenlaenge in Punkten (Modulen), 21 bis 177
    let size: Int
    private let dark: [Bool]

    /// Fehlerkorrektur "Q": ein Viertel des Codes darf zerkratzt oder
    /// verschmiert sein, wichtig fuer Ausgedrucktes.
    init?(_ text: String, correction: String = "Q") {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = correction
        guard let image = filter.outputImage else { return nil }

        // Ein Bildpunkt je Modul, in Graustufen
        let extent = image.extent.integral
        let width = Int(extent.width)
        let height = Int(extent.height)
        guard width > 0, height > 0 else { return nil }
        var pixels = [UInt8](repeating: 255, count: width * height)
        let context = CIContext(options: [.workingColorSpace: NSNull()])
        context.render(image, toBitmap: &pixels, rowBytes: width,
                       bounds: extent, format: .L8, colorSpace: CGColorSpaceCreateDeviceGray())

        // Core Image laesst einen schmalen Rand, den schneiden wir ab. Die drei
        // Suchmuster in den Ecken sind immer dunkel, begrenzen also den Code.
        var minX = width, minY = height, maxX = -1, maxY = -1
        for y in 0..<height {
            for x in 0..<width where pixels[y * width + x] < 128 {
                minX = min(minX, x); maxX = max(maxX, x)
                minY = min(minY, y); maxY = max(maxY, y)
            }
        }
        let size = maxX - minX + 1
        guard maxX >= 0, size == maxY - minY + 1, size >= 21 else { return nil }

        var dark = [Bool]()
        dark.reserveCapacity(size * size)
        for y in minY...maxY {
            for x in minX...maxX { dark.append(pixels[y * width + x] < 128) }
        }
        self.size = size
        self.dark = dark
    }

    /// Zeile y von oben, Spalte x von links
    func isDark(x: Int, y: Int) -> Bool {
        dark[y * size + x]
    }
}

/// Zeichnet den Code als Vektor, damit er in jeder Groesse scharf druckt.
/// Alle dunklen Felder in einem einzigen Pfad, so entstehen keine feinen
/// hellen Linien zwischen benachbarten Feldern.
struct QRCodeShape: Shape {
    let matrix: QRMatrix
    /// Heller Rand in Modulen. Vier sind Vorschrift, sonst scannt es schlecht.
    var quietZone = 4

    func path(in rect: CGRect) -> Path {
        let count = CGFloat(matrix.size + 2 * quietZone)
        let module = min(rect.width, rect.height) / count
        let origin = CGPoint(
            x: rect.midX - module * count / 2 + module * CGFloat(quietZone),
            y: rect.midY - module * count / 2 + module * CGFloat(quietZone)
        )
        var path = Path()
        for y in 0..<matrix.size {
            // Nebeneinanderliegende dunkle Felder als ein Rechteck
            var x = 0
            while x < matrix.size {
                guard matrix.isDark(x: x, y: y) else { x += 1; continue }
                let start = x
                while x < matrix.size, matrix.isDark(x: x, y: y) { x += 1 }
                path.addRect(CGRect(
                    x: origin.x + CGFloat(start) * module,
                    y: origin.y + CGFloat(y) * module,
                    width: CGFloat(x - start) * module,
                    height: module
                ))
            }
        }
        return path
    }
}

/// Schwarzer Code auf weissem Grund, auch im Dunkelmodus.
struct QRCodeView: View {
    let matrix: QRMatrix

    var body: some View {
        QRCodeShape(matrix: matrix)
            .fill(Color.black)
            .background(Color.white)
            .aspectRatio(1, contentMode: .fit)
    }
}
