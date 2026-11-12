import Foundation

/// Werte aus der Info.plist, die beim Bauen aus ios/project.yml kommen.
enum AppConfig {
    /// Server, mit dem die App spricht. Debug: localhost, Release: Vercel.
    static let apiBaseURL: URL = {
        guard
            let raw = Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as? String,
            let url = URL(string: raw)
        else {
            fatalError("APIBaseURL fehlt in der Info.plist, siehe ios/project.yml")
        }
        return url
    }()

    /// Der Name der App, an genau einer Stelle (APP_DISPLAY_NAME).
    static let displayName: String =
        Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "App"
}
