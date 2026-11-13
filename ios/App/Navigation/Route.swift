import SwiftUI

/// Wohin ein Tipp in einer Liste fuehrt. Jeder Tab hat seinen eigenen Stapel.
enum Route: Hashable {
    case event(String)
    case place(id: String, name: String)
    case person(id: String, name: String)
    case chat(eventID: String)
}

extension View {
    /// Ziele fuer NavigationLink(value: Route...), einmal je NavigationStack.
    func appDestinations() -> some View {
        navigationDestination(for: Route.self) { route in
            switch route {
            case .event(let id): EventView(eventID: id)
            case .place(let id, let name): PlaceScreen(placeID: id, fallbackName: name)
            case .person(let id, let name): PersonView(id: id, name: name)
            case .chat(let eventID): ChatView(eventID: eventID)
            }
        }
    }
}
