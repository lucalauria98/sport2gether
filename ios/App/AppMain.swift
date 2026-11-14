import SwiftUI

@main
struct AppMain: App {
    @State private var session: Session
    @State private var areas: AreaStore

    init() {
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
        // UI-Tests starten abgemeldet, ohne Gegend und mit allen Schaltern wie neu
        if env["UITEST_RESET"] == "1", let bundle = Bundle.main.bundleIdentifier {
            KeychainTokenStore().clear()
            UserDefaults.standard.removePersistentDomain(forName: bundle)
        }
        #endif
        let areas = AreaStore()
        #if DEBUG
        // "lat,lon,km,Name": Gegend vorgeben, dann entfaellt der erste Start
        if let raw = env["UITEST_AREA"] {
            let parts = raw.split(separator: ",").map(String.init)
            if parts.count == 4, let lat = Double(parts[0]), let lon = Double(parts[1]), let km = Int(parts[2]) {
                areas.save(Area(label: parts[3], lat: lat, lon: lon, radiusKm: km))
            }
        }
        #endif
        _areas = State(initialValue: areas)
        _session = State(initialValue: Session())
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(session)
                .environment(areas)
                .task { await session.refresh() }
        }
    }
}
