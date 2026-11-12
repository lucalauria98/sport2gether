import MapKit
import SwiftUI

/// Meldung mit optionalem "Erneut versuchen".
struct MessageView: View {
    let text: String
    let retry: (() -> Void)?

    var body: some View {
        VStack(spacing: 12) {
            Text(text).multilineTextAlignment(.center)
            if let retry { Button("Erneut versuchen", action: retry).buttonStyle(.bordered) }
        }
        .padding()
    }
}

/// Oeffnet Apple Karten mit Wegbeschreibung zum Ort.
struct RouteButton: View {
    let name: String
    let lat: Double
    let lon: Double

    var body: some View {
        Button {
            let item = MKMapItem(placemark: MKPlacemark(
                coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lon)))
            item.name = name
            item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDefault])
        } label: {
            Label("Route", systemImage: "arrow.triangle.turn.up.right.diamond")
        }
    }
}
