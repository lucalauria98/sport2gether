import EventKit
import EventKitUI
import SwiftUI

/// "In Kalender eintragen": Apples Fenster zum Anlegen eines Kalendertermins,
/// schon ausgefuellt. Seit iOS 17 braucht das keine Erlaubnis fuer den
/// Kalender, die App liest ihn nie.
struct CalendarSheet: UIViewControllerRepresentable {
    let event: EventDetail

    func makeUIViewController(context: Context) -> EKEventEditViewController {
        let store = EKEventStore()
        let entry = EKEvent(eventStore: store)
        entry.title = event.title == event.activityLabel ? event.title : "\(event.title) (\(event.activityLabel))"
        entry.startDate = event.startsAt
        entry.endDate = event.endsAt
        entry.location = event.place.name
        let place = CLLocation(latitude: event.place.lat, longitude: event.place.lon)
        let structured = EKStructuredLocation(title: event.place.name)
        structured.geoLocation = place
        entry.structuredLocation = structured
        entry.url = AppConfig.webPage("events/\(event.id)")
        entry.notes = event.description

        let controller = EKEventEditViewController()
        controller.eventStore = store
        controller.event = entry
        controller.editViewDelegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: EKEventEditViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator: NSObject, EKEventEditViewDelegate {
        func eventEditViewController(_ controller: EKEventEditViewController,
                                     didCompleteWith action: EKEventEditViewAction) {
            controller.dismiss(animated: true)
        }
    }
}
