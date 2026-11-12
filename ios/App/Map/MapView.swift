import MapKit
import SwiftUI

/// Startbildschirm: Karte mit Sportplaetzen. Ein Tipp oeffnet den Ort.
struct PlacesMapView: View {
    /// Solingen-Ohligs
    static let start = MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: 51.1665, longitude: 7.0075),
        span: MKCoordinateSpan(latitudeDelta: 0.04, longitudeDelta: 0.04)
    )

    @State private var model = MapModel()
    @State private var position: MapCameraPosition = .region(Self.start)
    @State private var selected: PlacePin?
    @State private var lastRegion = Self.start

    var body: some View {
        ZStack(alignment: .bottom) {
            Map(position: $position) {
                ForEach(model.pins) { pin in
                    Annotation(pin.name, coordinate: pin.coordinate, anchor: .bottom) {
                        // 44 pt Tippflaeche, auch wenn der Punkt selbst klein ist
                        PinView(pin: pin)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                            .onTapGesture { selected = pin }
                    }
                    .annotationTitles(pin.hasEvents ? .visible : .hidden)
                }
            }
            .onMapCameraChange(frequency: .onEnd) { context in
                lastRegion = context.region
                model.load(region: context.region)
            }

            VStack(spacing: 8) {
                StatusBanner(state: model.state, retry: { model.load(region: lastRegion) })
                Text("Kartendaten: OpenStreetMap")
                    .font(.caption2)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(.ultraThinMaterial, in: Capsule())
            }
            .padding(.bottom, 8)
        }
        .sheet(item: $selected) { pin in
            PlaceView(placeID: pin.id, fallbackName: pin.name)
                .presentationDetents([.medium, .large])
        }
    }
}

/// Markierung: Orte mit kommenden Terminen sind gross, farbig und tragen die Zahl.
private struct PinView: View {
    let pin: PlacePin

    var body: some View {
        if pin.hasEvents {
            ZStack {
                Circle().fill(.orange).frame(width: 34, height: 34)
                Text("\(pin.upcoming)").font(.subheadline.bold()).foregroundStyle(.white)
            }
            .overlay(Circle().stroke(.white, lineWidth: 2))
            .shadow(radius: 2)
            .accessibilityLabel("\(pin.name), \(pin.upcoming) kommende Termine")
        } else {
            Circle().fill(.gray.opacity(0.6)).frame(width: 12, height: 12)
                .overlay(Circle().stroke(.white, lineWidth: 1))
                .accessibilityLabel(pin.name)
        }
    }
}

private struct StatusBanner: View {
    let state: MapState
    let retry: () -> Void

    var body: some View {
        switch state {
        case .tooBig:
            banner { Text("Näher heranzoomen") }
        case .failed(let message):
            banner {
                VStack(spacing: 4) {
                    Text(message)
                    Button("Erneut versuchen", action: retry)
                }
            }
        case .loading, .ready:
            EmptyView()
        }
    }

    private func banner<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        content()
            .font(.footnote)
            .padding(10)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
    }
}
