import CoreLocation
import MapKit
import Foundation

/// Ein gefundener Ort fuer eine Gegend, schon gerundet.
struct FoundPlace: Equatable, Sendable {
    let name: String
    let lat: Double
    let lon: Double
}

enum PlaceFinderError: LocalizedError {
    case notFound
    case locationDenied
    case locationUnavailable

    var errorDescription: String? {
        switch self {
        case .notFound:
            "Diesen Ort haben wir nicht gefunden. Versuch es mit der Postleitzahl oder dem Namen der Stadt."
        case .locationDenied:
            "Die App darf deinen Standort nicht verwenden. Gib stattdessen deine Postleitzahl ein oder erlaube es in den Einstellungen."
        case .locationUnavailable:
            "Dein Standort ließ sich gerade nicht bestimmen. Gib stattdessen deine Postleitzahl ein."
        }
    }
}

/// Sucht einen Ort per Postleitzahl oder Name, oder einmalig ueber den Standort.
protocol PlaceFinder: Sendable {
    func search(_ text: String) async throws -> FoundPlace
    func currentLocation() async throws -> FoundPlace
    /// Adressen fuer einen Treffpunkt, nahe dem Punkt zuerst
    func addresses(_ text: String, nearLat: Double, nearLon: Double) async -> [FoundPlace]
    /// "Friedenstraße 12" fuer einen Punkt auf der Karte
    func addressName(lat: Double, lon: Double) async -> String?
}

/// Ueber Apples Dienste auf dem Geraet. Nichts davon geht an unseren Server,
/// gespeichert wird nur der gerundete Punkt der Gegend (L4).
struct DevicePlaceFinder: PlaceFinder {
    /// Fuenf Ziffern gelten als deutsche Postleitzahl, alles andere als Ortsname,
    /// auch im Ausland ("Maspalomas").
    func search(_ text: String) async throws -> FoundPlace {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        guard trimmed.count >= 2 else { throw PlaceFinderError.notFound }
        let isPostalCode = trimmed.count == 5 && trimmed.allSatisfy(\.isNumber)
        let query = isPostalCode ? "\(trimmed), Deutschland" : trimmed
        let marks = try? await CLGeocoder().geocodeAddressString(query)
        let mark = isPostalCode ? (marks?.first { $0.postalCode == trimmed } ?? marks?.first) : marks?.first
        guard let mark, let location = mark.location else { throw PlaceFinderError.notFound }
        return FoundPlace(
            name: Self.name(of: mark) ?? trimmed,
            lat: Area.round(location.coordinate.latitude),
            lon: Area.round(location.coordinate.longitude)
        )
    }

    func currentLocation() async throws -> FoundPlace {
        let coordinate = try await OneTimeLocation().request()
        let location = CLLocation(latitude: coordinate.latitude, longitude: coordinate.longitude)
        let mark = try? await CLGeocoder().reverseGeocodeLocation(location).first
        return FoundPlace(
            name: mark.flatMap(Self.name) ?? "Mein Ort",
            lat: Area.round(coordinate.latitude),
            lon: Area.round(coordinate.longitude)
        )
    }

    func addresses(_ text: String, nearLat: Double, nearLon: Double) async -> [FoundPlace] {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        guard trimmed.count >= 3 else { return [] }
        // Orte wie Cafés, Gemeindehäuser, Bibliotheken über Apple Karten (E23)
        let pois = await pointsOfInterest(trimmed, nearLat: nearLat, nearLon: nearLon)
        return pois + (await streetAddresses(trimmed, nearLat: nearLat, nearLon: nearLon))
    }

    private func pointsOfInterest(_ text: String, nearLat: Double, nearLon: Double) async -> [FoundPlace] {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = text
        request.resultTypes = .pointOfInterest
        request.region = MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: nearLat, longitude: nearLon),
            latitudinalMeters: 30_000, longitudinalMeters: 30_000)
        guard let response = try? await MKLocalSearch(request: request).start() else { return [] }
        return response.mapItems.prefix(5).compactMap { item in
            guard let name = item.name else { return nil }
            let mark = item.placemark
            let street = [mark.thoroughfare, mark.subThoroughfare].compactMap { $0 }.joined(separator: " ")
            return FoundPlace(name: street.isEmpty ? name : "\(name), \(street)",
                              lat: mark.coordinate.latitude, lon: mark.coordinate.longitude)
        }
    }

    private func streetAddresses(_ trimmed: String, nearLat: Double, nearLon: Double) async -> [FoundPlace] {
        let region = CLCircularRegion(
            center: CLLocationCoordinate2D(latitude: nearLat, longitude: nearLon),
            radius: 30_000, identifier: "gegend")
        let marks = (try? await CLGeocoder().geocodeAddressString(trimmed, in: region)) ?? []
        return marks.prefix(3).compactMap { mark in
            guard let location = mark.location else { return nil }
            let street = [mark.thoroughfare, mark.subThoroughfare].compactMap { $0 }.joined(separator: " ")
            let name = [street.isEmpty ? mark.name : street, mark.locality].compactMap { $0 }.joined(separator: ", ")
            return FoundPlace(name: name, lat: location.coordinate.latitude, lon: location.coordinate.longitude)
        }
    }

    func addressName(lat: Double, lon: Double) async -> String? {
        let mark = try? await CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: lat, longitude: lon)).first
        guard let mark else { return nil }
        let street = [mark.thoroughfare, mark.subThoroughfare].compactMap { $0 }.joined(separator: " ")
        return street.isEmpty ? mark.name : street
    }

    /// "Solingen-Ohligs" oder "Solingen"
    static func name(of mark: CLPlacemark) -> String? {
        if let city = mark.locality, let part = mark.subLocality, part != city {
            return "\(city)-\(part)"
        }
        return mark.locality ?? mark.subLocality
    }
}

/// Fragt einmal nach dem Standort, grob auf einen Kilometer genau.
@MainActor
final class OneTimeLocation: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocationCoordinate2D, Error>?

    func request() async throws -> CLLocationCoordinate2D {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            handle(manager.authorizationStatus)
        }
    }

    private func handle(_ status: CLAuthorizationStatus) {
        switch status {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: finish(.failure(PlaceFinderError.locationDenied))
        default: manager.requestLocation()
        }
    }

    private func finish(_ result: Result<CLLocationCoordinate2D, Error>) {
        continuation?.resume(with: result)
        continuation = nil
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in
            if status != .notDetermined, self.continuation != nil { self.handle(status) }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let coordinate = locations.last?.coordinate else { return }
        Task { @MainActor in self.finish(.success(coordinate)) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.finish(.failure(PlaceFinderError.locationUnavailable)) }
    }
}

/// Fuer UI-Tests: Solingen-Ohligs ohne Netz und ohne Rueckfrage.
struct FakePlaceFinder: PlaceFinder {
    func search(_ text: String) async throws -> FoundPlace {
        switch text {
        case "42697": FoundPlace(name: "Solingen-Ohligs", lat: 51.17, lon: 7.01)
        case "42651": FoundPlace(name: "Solingen-Mitte", lat: 51.17, lon: 7.08)
        case "Maspalomas": FoundPlace(name: "Maspalomas", lat: 27.76, lon: -15.59)
        default: throw PlaceFinderError.notFound
        }
    }

    func currentLocation() async throws -> FoundPlace {
        FoundPlace(name: "Solingen-Ohligs", lat: 51.17, lon: 7.01)
    }

    func addresses(_ text: String, nearLat: Double, nearLon: Double) async -> [FoundPlace] {
        text.count >= 3 ? [FoundPlace(name: "Teststraße 1, Solingen", lat: 51.1712, lon: 7.0123)] : []
    }

    func addressName(lat: Double, lon: Double) async -> String? { "Teststraße 1" }
}

enum PlaceFinders {
    /// In UI-Tests der Ersatz, sonst Apples Dienste.
    static let current: any PlaceFinder = {
        #if DEBUG
        if ProcessInfo.processInfo.environment["UITEST_FAKE_PLACES"] == "1" { return FakePlaceFinder() }
        #endif
        return DevicePlaceFinder()
    }()
}
