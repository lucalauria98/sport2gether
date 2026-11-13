import Foundation

/// Werte aus der Info.plist, die beim Bauen aus ios/project.yml kommen.
enum AppConfig {
    /// Server, mit dem die App spricht. Debug: localhost oder der Mac im WLAN,
    /// Release: die oeffentliche Adresse. In Debug-Builds kann API_BASE_URL
    /// aus der Umgebung das ueberschreiben (UI-Tests gegen localhost).
    static let apiBaseURL: URL = {
        #if DEBUG
        if let raw = ProcessInfo.processInfo.environment["API_BASE_URL"], let url = URL(string: raw) {
            return url
        }
        #endif
        guard
            let raw = Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as? String,
            let url = URL(string: raw)
        else {
            fatalError("APIBaseURL fehlt in der Info.plist, siehe ios/project.yml")
        }
        return url
    }()

    /// Seite der Webseite, etwa die Rechtstexte. Es gibt nur eine Fassung.
    static func webPage(_ path: String) -> URL {
        apiBaseURL.appending(path: path)
    }

    /// Wie webPage, fuer Pfade vom Server mit fuehrendem Schraegstrich.
    static func webPage(path: String) -> URL {
        webPage(String(path.drop { $0 == "/" }))
    }

    /// Der Name der App, an genau einer Stelle (APP_DISPLAY_NAME).
    static let displayName: String =
        Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "App"
}
