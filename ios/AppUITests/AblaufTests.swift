import XCTest

/// Der ganze Ablauf aus KONZEPT.md 1.1, wie ein Mensch ihn tippt. Braucht den
/// Entwicklungsserver ohne Mailversand, dann steht der Code in der App:
///
///     npm run dev          (im Hauptordner)
///     cd ios && xcodebuild test -scheme AppUITests \
///       -destination "platform=iOS Simulator,name=iPhone 17 Pro"
@MainActor
final class AblaufTests: XCTestCase {
    var app: XCUIApplication!

    /// Startet die App abgemeldet gegen den lokalen Server.
    private func start() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchEnvironment["API_BASE_URL"] =
            ProcessInfo.processInfo.environment["UITEST_API_BASE_URL"] ?? "http://localhost:3000"
        app.launchEnvironment["UITEST_RESET"] = "1"
        app.launchArguments += ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
    }

    // MARK: Ablaeufe

    /// Termine → Termin → Zusagen → Anmeldung mit Code und Name → dabei → Absagen
    func testZusagenMitAnmeldungUndAbsagen() {
        start()
        app.tabBars.buttons["Termine"].tap()
        // Erste Zelle mit Knopf, die Tagesueberschriften sind auch Zellen
        let firstEvent = app.cells.buttons.firstMatch
        XCTAssertTrue(firstEvent.waitForExistence(timeout: 10), "Keine Termine. Lief npm run db:seed?")
        firstEvent.tap()

        let join = element("event.join")
        XCTAssertTrue(join.waitForExistence(timeout: 10), "Kein Zusagen-Knopf")
        snapshot("1-termin")
        join.tap()
        signIn(name: "Uli Test")

        // Nach der Anmeldung sagt die App von selbst zu
        let going = element("event.going.me")
        let waiting = element("event.waiting.me")
        XCTAssertTrue(waitForAny([going, waiting], timeout: 10), "Nach der Anmeldung nicht dabei")
        snapshot("2-dabei")
        XCTAssertTrue(app.staticTexts["Uli Test (du)"].exists, "Eigener Name fehlt in der Liste")

        element("event.leave").tap()
        confirm("event.confirmLeave")
        XCTAssertTrue(element("event.join").waitForExistence(timeout: 10), "Nach dem Absagen kein Zusagen-Knopf")

        // Meine Termine ist danach leer, bis man wieder zusagt
        app.tabBars.buttons["Profil"].tap()
        XCTAssertTrue(app.staticTexts["Uli Test"].waitForExistence(timeout: 5))
        deleteAccount()
    }

    /// Neu → Ort auf der Karte → Formular → Termin steht → bearbeiten → absagen → melden
    func testTerminAnlegenBearbeitenAbsagen() {
        start()
        app.tabBars.buttons["Neu"].tap()
        XCTAssertTrue(element("create.hint").waitForExistence(timeout: 5))
        tapSomePin()
        signIn(name: "Ana Test")

        let save = app.buttons["form.save"]
        XCTAssertTrue(save.waitForExistence(timeout: 10), "Formular kam nicht")
        snapshot("4-formular")
        let title = "UI-Test \(Int.random(in: 1000...9999))"
        chooseOwnActivity("Frisbee")
        let titleField = app.textFields["form.title"]
        titleField.tap()
        titleField.typeText(title)
        save.tap()

        // Ueberschneidung: trotzdem anlegen
        let force = app.buttons["form.force"]
        if force.waitForExistence(timeout: 3) { force.tap() }

        XCTAssertTrue(app.staticTexts[title].waitForExistence(timeout: 10), "Neuer Termin nicht zu sehen")
        XCTAssertTrue(element("event.going.me").exists, "Wer anlegt, ist nicht dabei")
        snapshot("5-angelegt")

        // Bearbeiten: Ueberschrift aendern
        scrollTo("event.edit").tap()
        let editTitle = app.textFields["form.title"]
        XCTAssertTrue(editTitle.waitForExistence(timeout: 5))
        editTitle.tap()
        editTitle.typeText(" neu")
        app.buttons["form.save"].tap()
        XCTAssertTrue(app.staticTexts["\(title) neu"].waitForExistence(timeout: 10), "Aenderung nicht zu sehen")

        // Absagen mit Grund
        scrollTo("event.cancel").tap()
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        alert.textFields.firstMatch.typeText("Regen")
        alert.buttons["Absagen"].tap()
        app.swipeDown()
        XCTAssertTrue(element("event.cancelled").waitForExistence(timeout: 10), "Nicht als abgesagt markiert")
        snapshot("6-abgesagt")

        // Melden
        element("event.more").tap()
        app.buttons["Termin melden"].tap()
        app.buttons["report.send"].tap()
        XCTAssertTrue(element("report.sent").waitForExistence(timeout: 10))
        app.buttons["Fertig"].tap()

        // Meine Termine zeigt den abgesagten Termin
        app.tabBars.buttons["Termine"].tap()
        app.segmentedControls.buttons["Meine"].tap()
        XCTAssertTrue(app.staticTexts["\(title) neu"].waitForExistence(timeout: 10), "Fehlt in Meine Termine")
        snapshot("7-meine")

        app.tabBars.buttons["Profil"].tap()
        deleteAccount()
    }

    /// Ohne Anmeldung: Karte, Ort, Termin lesen und Rechtstexte finden
    func testLesenOhneAnmeldung() {
        start()
        tapSomePin()
        XCTAssertTrue(app.buttons["place.create"].waitForExistence(timeout: 10), "Ortsseite kam nicht")
        snapshot("0-ort")
        app.buttons["Schließen"].tap()

        app.tabBars.buttons["Termine"].tap()
        app.segmentedControls.buttons["Meine"].tap()
        XCTAssertTrue(app.buttons["Anmelden"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Profil"].tap()
        XCTAssertTrue(element("profile.signedOut").waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Datenschutz"].exists)
        XCTAssertTrue(app.buttons["Nutzungsbedingungen"].exists)
        XCTAssertTrue(app.buttons["Impressum"].exists)
    }

    // MARK: Hilfen

    /// Bildschirmfoto im Testergebnis, zum Ansehen ohne Simulator.
    private func snapshot(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any)[id].firstMatch
    }

    private func signIn(name: String) {
        let email = app.textFields["login.email"]
        XCTAssertTrue(email.waitForExistence(timeout: 10), "Anmeldung kam nicht")
        email.tap()
        email.typeText("ui-\(UUID().uuidString.prefix(8).lowercased())@test.local")
        app.buttons["login.sendCode"].tap()

        let useCode = app.buttons["login.useDevCode"]
        XCTAssertTrue(useCode.waitForExistence(timeout: 10),
                      "Kein Code in der App. Laeuft npm run dev ohne SMTP_URL?")
        snapshot("login-code")
        useCode.tap()

        let nameField = app.textFields["login.name"]
        XCTAssertTrue(nameField.waitForExistence(timeout: 10), "Kein Namensschritt fuer neues Konto")
        nameField.tap()
        nameField.typeText(name)
        app.buttons["login.saveName"].tap()
        XCTAssertTrue(waitForGone(nameField, timeout: 10), "Anmeldung schliesst nicht")
    }

    private func chooseOwnActivity(_ text: String) {
        app.buttons["form.activity"].tap()
        let other = app.buttons["activity.custom"]
        XCTAssertTrue(other.waitForExistence(timeout: 5), "Auswahl der Aktivitaet kam nicht")
        snapshot("3-aktivitaet")
        other.tap()
        let field = app.textFields["form.customActivity"]
        XCTAssertTrue(field.waitForExistence(timeout: 5), "Feld fuer eigene Aktivitaet fehlt")
        field.tap()
        field.typeText(text)
    }

    /// Tippt auf einen sichtbaren Ort auf der Karte.
    private func tapSomePin() {
        let pins = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH 'pin'"))
        XCTAssertTrue(pins.firstMatch.waitForExistence(timeout: 15), "Keine Orte auf der Karte")
        for i in 0..<min(pins.count, 40) {
            let pin = pins.element(boundBy: i)
            if pin.isHittable {
                pin.tap()
                return
            }
        }
        XCTFail("Kein Ort antippbar")
    }

    private func deleteAccount() {
        scrollTo("profile.delete").tap()
        confirm("profile.confirmDelete")
        let ok = app.alerts.buttons["OK"]
        XCTAssertTrue(ok.waitForExistence(timeout: 10), "Keine Bestaetigung nach dem Loeschen")
        ok.tap()
        XCTAssertTrue(element("profile.signedOut").waitForExistence(timeout: 5))
    }

    /// Knopf in einem Bestaetigungsdialog, ueber die Kennung oder als erster Knopf.
    private func confirm(_ id: String) {
        let byID = app.buttons[id].firstMatch
        if byID.waitForExistence(timeout: 3) {
            byID.tap()
        } else {
            app.sheets.firstMatch.buttons.firstMatch.tap()
        }
    }

    private func scrollTo(_ id: String) -> XCUIElement {
        let target = element(id)
        scrollUntilVisible(target)
        return target
    }

    private func scrollUntilVisible(_ target: XCUIElement) {
        var tries = 0
        while !(target.exists && target.isHittable) && tries < 8 {
            app.swipeUp()
            tries += 1
        }
    }

    private func waitForAny(_ elements: [XCUIElement], timeout: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if elements.contains(where: { $0.exists }) { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        return false
    }

    private func waitForGone(_ element: XCUIElement, timeout: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if !element.exists { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        return false
    }
}
