import MapKit
import SwiftUI

/// Karte mit Orten und dem Umkreis der eigenen Gegenden. Laedt bei jeder
/// Bewegung und nach jeder Aenderung neu, damit neue Termine gleich als Zahl
/// am Ort stehen.
struct PlacesMap: View {
    /// Solingen-Ohligs
    static let start = MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: 51.1665, longitude: 7.0075),
        span: MKCoordinateSpan(latitudeDelta: 0.04, longitudeDelta: 0.04)
    )

    let areas: [Area]
    /// Nur Orte mit kommenden Terminen in den Gegenden (Karte der Startseite).
    /// Sonst alle Orte, zum Auswaehlen beim Anlegen.
    let onlyWithEvents: Bool
    /// Sportplaetze zeigen (beim Anlegen abschaltbar)
    let showPins: Bool
    /// Tipp auf eine freie Stelle der Karte, etwa fuer einen Treffpunkt
    let onTapMap: ((CLLocationCoordinate2D) -> Void)?
    /// Markierung fuer einen gerade gewaehlten Treffpunkt
    let marker: CLLocationCoordinate2D?
    let onSelect: (PlacePin) -> Void

    @Environment(Session.self) private var session
    @State private var model = MapModel()
    @State private var position: MapCameraPosition
    @State private var lastRegion: MKCoordinateRegion

    init(initialRegion: MKCoordinateRegion = Self.start, areas: [Area] = [],
         onlyWithEvents: Bool = false, showPins: Bool = true,
         marker: CLLocationCoordinate2D? = nil,
         onTapMap: ((CLLocationCoordinate2D) -> Void)? = nil,
         onSelect: @escaping (PlacePin) -> Void) {
        self.areas = areas
        self.onlyWithEvents = onlyWithEvents
        self.showPins = showPins
        self.marker = marker
        self.onTapMap = onTapMap
        self.onSelect = onSelect
        _position = State(initialValue: .region(initialRegion))
        _lastRegion = State(initialValue: initialRegion)
    }

    /// Auf der Startseiten-Karte nur Orte mit Terminen im eigenen Umkreis.
    private var visiblePins: [PlacePin] {
        guard showPins else { return [] }
        guard onlyWithEvents else { return model.pins }
        return model.pins.filter { pin in
            pin.hasEvents && areas.contains { area in
                CLLocation(latitude: area.lat, longitude: area.lon)
                    .distance(from: CLLocation(latitude: pin.lat, longitude: pin.lon))
                    <= Double(area.maxRadiusKm * 1000)
            }
        }
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            MapReader { proxy in
            Map(position: $position) {
                if let marker {
                    Marker("Treffpunkt", systemImage: "mappin", coordinate: marker)
                        .tint(.orange)
                }
                // Umkreis der eigenen Gegenden
                ForEach(areas) { area in
                    MapCircle(center: area.center, radius: CLLocationDistance(area.radiusKm * 1000))
                        .foregroundStyle(.orange.opacity(0.07))
                        .stroke(.orange.opacity(0.6), lineWidth: 2)
                }
                ForEach(visiblePins) { pin in
                    Annotation(pin.name, coordinate: pin.coordinate, anchor: .center) {
                        // 44 pt Tippflaeche, auch wenn der Punkt selbst klein ist
                        PinView(pin: pin)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                            .onTapGesture { onSelect(pin) }
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(pin.hasEvents ? "\(pin.name), \(pin.upcoming) kommende Termine" : pin.name)
                            .accessibilityAddTraits(.isButton)
                            .accessibilityIdentifier(pin.hasEvents ? "pin.withEvents" : "pin")
                            .accessibilityAction { onSelect(pin) }
                    }
                    .annotationTitles(pin.hasEvents ? .visible : .hidden)
                }
            }
            .onTapGesture { point in
                guard let onTapMap, let coordinate = proxy.convert(point, from: .local) else { return }
                onTapMap(coordinate)
            }
            .onMapCameraChange(frequency: .onEnd) { context in
                lastRegion = context.region
                model.eventsOnly = onlyWithEvents
                model.load(region: context.region)
            }
            .onChange(of: session.changes) { model.load(region: lastRegion) }
            .accessibilityIdentifier("map")
            }

            VStack(spacing: 8) {
                StatusBanner(state: model.state, retry: { model.load(region: lastRegion) })
                if onlyWithEvents, model.state == .ready, visiblePins.isEmpty {
                    Text("Hier ist gerade nichts geplant.")
                        .font(.footnote)
                        .padding(10)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
                }
                Text("Kartendaten: OpenStreetMap")
                    .font(.caption2)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(.ultraThinMaterial, in: Capsule())
            }
            .padding(.bottom, 8)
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
        } else {
            Circle().fill(.gray.opacity(0.6)).frame(width: 14, height: 14)
                .overlay(Circle().stroke(.white, lineWidth: 1))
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
