import SwiftUI

@main
struct AppMain: App {
    @State private var session: Session

    init() {
        #if DEBUG
        // UI-Tests starten abgemeldet
        if ProcessInfo.processInfo.environment["UITEST_RESET"] == "1" {
            KeychainTokenStore().clear()
        }
        #endif
        _session = State(initialValue: Session())
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(session)
                .task { await session.refresh() }
        }
    }
}
