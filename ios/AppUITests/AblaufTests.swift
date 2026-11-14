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

    /// Startet die App abgemeldet gegen den lokalen Server. Mit Gegend
    /// Solingen-Ohligs, 5 km, sonst beginnt sie mit dem ersten Start.
    private func start(withArea: Bool = true) {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchEnvironment["API_BASE_URL"] =
            ProcessInfo.processInfo.environment["UITEST_API_BASE_URL"] ?? "http://localhost:3000"
        app.launchEnvironment["UITEST_RESET"] = "1"
        app.launchEnvironment["UITEST_FAKE_PLACES"] = "1"
        if withArea { app.launchEnvironment["UITEST_AREA"] = "51.17,7.01,5,Ohligs" }
        app.launchArguments += ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
    }

    // MARK: Ablaeufe

    /// Termine → Termin → Zusagen → Anmeldung mit Code und Name → dabei → Absagen
    func testZusagenMitAnmeldungUndAbsagen() {
        start()
        // Startseite "In deiner Naehe"; erste Zelle ist die Gegend, dann Tage
        XCTAssertTrue(element("nearby.areas").waitForExistence(timeout: 10))
        snapshot("0-naehe")
        let firstEvent = app.cells.buttons.matching(NSPredicate(format: "label CONTAINS 'dabei'")).firstMatch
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

        // Folgen (E6): auf den Namen der Person, die den Termin angelegt hat
        let creator = element("event.creator")
        XCTAssertTrue(creator.waitForExistence(timeout: 5), "Kein Link zur Person")
        let creatorName = creator.label.replacingOccurrences(of: "Angelegt von ", with: "")
        creator.tap()
        let follow = app.buttons["person.follow"]
        XCTAssertTrue(follow.waitForExistence(timeout: 10), "Personenseite kam nicht")
        // Vertrauen (E22): Mitglied seit steht bei jeder Person
        XCTAssertTrue(element("person.trust").label.contains("Mitglied seit"), "Kein Mitglied seit")
        follow.tap()
        XCTAssertTrue(app.buttons["person.unfollow"].waitForExistence(timeout: 10), "Folgen hat nicht geklappt")
        snapshot("2b-person")
        app.navigationBars.buttons.element(boundBy: 0).tap()

        let me = app.staticTexts["Uli Test (du)"]
        scrollUntilVisible(me)
        XCTAssertTrue(me.exists, "Eigener Name fehlt in der Liste")

        app.buttons["event.leave"].firstMatch.tap()
        confirm("event.confirmLeave")
        XCTAssertTrue(element("event.join").waitForExistence(timeout: 10), "Nach dem Absagen kein Zusagen-Knopf")

        // Meine Termine ist danach leer, bis man wieder zusagt
        app.tabBars.buttons["Profil"].tap()
        XCTAssertTrue(app.staticTexts["Uli Test"].waitForExistence(timeout: 5))
        // Wem man folgt, steht im Profil
        app.buttons["profile.follows"].tap()
        XCTAssertTrue(app.staticTexts[creatorName].waitForExistence(timeout: 10), "\(creatorName) fehlt unter Du folgst")
        snapshot("2c-leute")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        deleteAccount()
    }

    /// Neu → Ort auf der Karte → Formular → Termin steht → bearbeiten → absagen → melden
    func testTerminAnlegenBearbeitenAbsagen() {
        start()
        app.tabBars.buttons["Neu"].tap()
        XCTAssertTrue(element("create.hint").waitForExistence(timeout: 5))
        // Ort suchen statt auf der Karte tippen
        let placeSearch = app.searchFields.firstMatch
        placeSearch.tap()
        placeSearch.typeText("Bolzplatz")
        let hit = app.buttons["search.hit"].firstMatch
        XCTAssertTrue(hit.waitForExistence(timeout: 10), "Keine Treffer fuer Bolzplatz")
        snapshot("3a-ortssuche")
        hit.tap()
        signIn(name: "Ana Test")

        let save = app.buttons["form.save"]
        XCTAssertTrue(save.waitForExistence(timeout: 10), "Formular kam nicht")
        snapshot("4-formular")
        let title = "UI-Test \(Int.random(in: 1000...9999))"
        chooseOwnActivity("Kubb")
        // Jede Woche (E13)
        app.buttons["form.repeat"].tap()
        app.buttons["Wöchentlich"].tap()
        // Einen zweiten Wochentag dazu, der des ersten Termins ist fest
        let extraDay = (1...7).map { app.buttons["form.day.\($0)"] }
            .first { $0.waitForExistence(timeout: 2) && ($0.value as? String ?? "").isEmpty }
        XCTAssertNotNil(extraDay, "Keine Wochentage zum Antippen")
        extraDay?.tap()
        XCTAssertTrue(element("form.repeatSummary").label.contains(" und "), "Zwei Tage nicht in der Vorschau")
        snapshot("4a-wochentage")
        let titleField = app.textFields["form.title"]
        app.swipeUp()
        titleField.tap()
        titleField.typeText(title + "\n")
        save.tap()

        // Ueberschneidung: trotzdem anlegen
        let force = app.buttons["form.force"]
        if force.waitForExistence(timeout: 6) { force.tap() }

        XCTAssertTrue(app.staticTexts[title].waitForExistence(timeout: 10), "Neuer Termin nicht zu sehen")
        XCTAssertTrue(element("event.going.me").exists, "Wer anlegt, ist nicht dabei")
        XCTAssertTrue(element("event.series").exists, "Serie nicht zu sehen")
        XCTAssertTrue(app.staticTexts["event.series"].label.contains(" und "), "Serie nicht an zwei Tagen")
        snapshot("5-angelegt")

        // In den Kalender: Apples Fenster kommt ausgefuellt
        element("event.calendar").tap()
        let calendarTitle = app.textFields.matching(NSPredicate(format: "value CONTAINS 'UI-Test'")).firstMatch
        XCTAssertTrue(calendarTitle.waitForExistence(timeout: 10), "Kalenderfenster kam nicht")
        snapshot("5a-kalender")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        let discard = app.buttons["Änderungen verwerfen"]
        if discard.waitForExistence(timeout: 2) { discard.tap() }

        // Aushang mit QR-Code: Vorschau, PDF, Drucken
        scrollTo("event.poster").tap()
        XCTAssertTrue(element("poster.preview").waitForExistence(timeout: 5), "Aushang kam nicht")
        XCTAssertTrue(app.buttons["poster.share"].waitForExistence(timeout: 5), "Kein PDF")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'nächsten Termin der Serie'")).firstMatch.exists,
                      "Hinweis zur Serie fehlt")
        snapshot("5b-aushang")
        // Apples Druckfenster kommt, mit dem X oben links wieder zu
        app.buttons["poster.print"].tap()
        let printOptions = app.navigationBars["Optionen"]
        XCTAssertTrue(printOptions.waitForExistence(timeout: 10), "Druckfenster kam nicht")
        snapshot("5c-drucken")
        printOptions.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(waitForGone(printOptions, timeout: 5), "Druckfenster geht nicht zu")
        app.buttons["poster.done"].tap()

        // Gruppenchat der Serie (E21): schreiben, sehen, wieder loeschen
        scrollTo("event.chat").tap()
        let input = element("chat.input")
        XCTAssertTrue(input.waitForExistence(timeout: 10), "Chat kam nicht")
        XCTAssertTrue(app.staticTexts["Ein Chat für alle Termine der Serie"].exists, "Hinweis zur Serie fehlt")
        input.tap()
        input.typeText("Bringt jemand einen Ball mit?")
        app.buttons["chat.send"].tap()
        let sentMessage = app.staticTexts["Bringt jemand einen Ball mit?"]
        XCTAssertTrue(sentMessage.waitForExistence(timeout: 10), "Nachricht nicht zu sehen")
        snapshot("5d-chat")
        sentMessage.press(forDuration: 1.2)
        let deleteMessage = app.buttons["Löschen"]
        XCTAssertTrue(deleteMessage.waitForExistence(timeout: 5), "Kein Löschen im Menue")
        deleteMessage.tap()
        XCTAssertTrue(waitForGone(sentMessage, timeout: 10), "Nachricht nicht geloescht")
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // Bearbeiten: Ueberschrift aendern
        scrollTo("event.edit").tap()
        XCTAssertTrue(app.buttons["form.save"].waitForExistence(timeout: 5), "Formular kam nicht")
        let editTitle = scrollTo("form.title")
        XCTAssertTrue(editTitle.exists, "Keine Ueberschrift im Formular")
        editTitle.tap()
        editTitle.typeText(" neu\n")
        app.buttons["form.save"].tap()
        let changed = app.staticTexts["\(title) neu"]
        for _ in 0..<4 where !changed.waitForExistence(timeout: 2) { app.swipeDown() }
        XCTAssertTrue(changed.exists, "Aenderung nicht zu sehen")

        // Nur diesen Termin absagen, mit Grund
        scrollTo("event.cancel").tap()
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        alert.textFields.firstMatch.typeText("Regen")
        alert.buttons["Absagen"].tap()
        app.swipeDown()
        XCTAssertTrue(element("event.cancelled").waitForExistence(timeout: 10), "Nicht als abgesagt markiert")
        snapshot("6-abgesagt")

        // Dann die ganze Serie beenden
        scrollTo("event.endSeries").tap()
        confirm("event.confirmEndSeries")
        XCTAssertTrue(scrollTo("event.seriesEnded").waitForExistence(timeout: 10), "Serie nicht beendet")
        snapshot("6b-serie-beendet")
        // Melden
        element("event.more").tap()
        app.buttons["Termin melden"].tap()
        app.buttons["report.send"].tap()
        XCTAssertTrue(element("report.sent").waitForExistence(timeout: 10))
        app.buttons["Fertig"].tap()

        // Meine Termine zeigt den abgesagten Termin
        app.tabBars.buttons["Meine Termine"].tap()
        XCTAssertTrue(app.staticTexts["\(title) neu"].firstMatch.waitForExistence(timeout: 10), "Fehlt in Meine Termine")
        snapshot("7-meine")

        app.tabBars.buttons["Profil"].tap()
        deleteAccount()
    }

    /// Treffpunkt abseits der Sportplaetze (E20): Sportplaetze ausblenden, auf
    /// die Karte tippen, benennen, nur mit Link anlegen, einladen. Dann eine
    /// Idee schicken.
    func testTreffpunktNurMitLinkUndFeedback() {
        start()
        app.tabBars.buttons["Neu"].tap()
        XCTAssertTrue(element("create.hint").waitForExistence(timeout: 5))

        // Adresssuche bietet einen Treffpunkt an
        let search = app.searchFields.firstMatch
        search.tap()
        search.typeText("Teststraße")
        XCTAssertTrue(app.buttons["search.address"].firstMatch.waitForExistence(timeout: 10), "Keine Adresse angeboten")
        app.buttons["Schließen"].firstMatch.tap()

        // Sportplaetze aus, irgendwo auf die Karte tippen
        app.buttons["create.togglePlaces"].tap()
        let map = element("map")
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        map.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).tap()
        signIn(name: "Tom Test")

        let label = app.textFields["meetpoint.label"]
        XCTAssertTrue(label.waitForExistence(timeout: 10), "Treffpunkt benennen kam nicht")
        XCTAssertTrue(waitForValue(label, "Teststraße 1"), "Adresse nicht vorbelegt")
        snapshot("t1-treffpunkt")
        label.tap()
        label.typeText(XCUIKeyboardKey.delete.rawValue.repeating(20) + "Bei Tom")
        app.buttons["meetpoint.next"].tap()

        XCTAssertTrue(app.buttons["form.save"].waitForExistence(timeout: 10), "Formular kam nicht")
        chooseOwnActivity("Spieleabend")
        // Eigene Aktivitaet bekommt eine Kategorie (E23)
        let category = app.buttons["form.category"]
        XCTAssertTrue(category.waitForExistence(timeout: 5), "Keine Auswahl der Art")
        category.tap()
        app.buttons["🎲 Spiele"].tap()
        // Wiederholen wie im Kalender: Eigene, monatlich
        app.buttons["form.repeat"].tap()
        app.buttons["Eigene"].tap()
        let freq = app.buttons["form.freq"]
        XCTAssertTrue(freq.waitForExistence(timeout: 5), "Keine Häufigkeit unter Eigene")
        freq.tap()
        app.buttons["Monatlich"].tap()
        XCTAssertTrue(element("form.monthRule").waitForExistence(timeout: 5), "Keine Auswahl, wann im Monat")
        XCTAssertTrue(scrollTo("form.repeatSummary").label.contains("Monat"), "Monatlich nicht in der Vorschau")
        snapshot("t2a-monatlich")
        app.swipeUp()
        // Auf den Schalter selbst, die Beschriftung schaltet nicht
        app.switches["form.linkOnly"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
        XCTAssertEqual(app.switches["form.linkOnly"].firstMatch.value as? String, "1", "Schalter nicht an")
        snapshot("t2-formular")
        // Zielgruppe (E24): ohne eigene Angabe im Profil gibt es einen Hinweis
        scrollTo("form.limitAudience")
        app.switches["form.limitAudience"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
        let women = app.buttons["form.gender.female"]
        XCTAssertTrue(women.waitForExistence(timeout: 5), "Keine Auswahl Frauen")
        women.tap()
        XCTAssertTrue(element("form.audienceSummary").label.contains("Nur für Frauen"), "Zielgruppe nicht in der Vorschau")
        app.buttons["form.save"].tap()
        let ownProblem = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Du selbst passt nicht'")).firstMatch
        XCTAssertTrue(ownProblem.waitForExistence(timeout: 10), "Kein Hinweis zur eigenen Zielgruppe")
        snapshot("t2b-zielgruppe")
        scrollTo("form.limitAudience")
        app.switches["form.limitAudience"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
        app.buttons["form.save"].tap()

        XCTAssertTrue(element("event.linkOnly").waitForExistence(timeout: 10), "Nicht als nur mit Link markiert")
        XCTAssertTrue(app.staticTexts["event.series"].label.contains("Monat"), "Nicht monatlich")
        XCTAssertTrue(app.staticTexts["Spieleabend"].firstMatch.exists)
        snapshot("t3-termin")
        // Einladen: Knopf da und antippbar, das Teilen selbst macht iOS
        XCTAssertTrue(element("event.share").isHittable, "Kein Einladen-Knopf")
        // Aushang darf, wer angelegt hat, mit Hinweis auf den geheimen Link
        scrollTo("event.poster").tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'nur mit Link sichtbar'")).firstMatch
            .waitForExistence(timeout: 5), "Hinweis nur mit Link fehlt")
        app.buttons["poster.done"].tap()

        // Feedback
        app.tabBars.buttons["Profil"].tap()
        scrollTo("profile.feedback").tap()
        let text = app.textFields["feedback.text"]
        XCTAssertTrue(text.waitForExistence(timeout: 5))
        text.typeText("Dunkelmodus wäre schön")
        app.buttons["feedback.send"].tap()
        XCTAssertTrue(element("feedback.sent").waitForExistence(timeout: 10), "Feedback nicht angekommen")
        snapshot("t5-feedback")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        deleteAccount()
    }

    /// Ohne Anmeldung: Karte, Ort, Termin lesen und Rechtstexte finden
    func testLesenOhneAnmeldung() {
        start()
        // Karte nur auf Wunsch, ueber den Knopf oben rechts
        element("nearby.map").tap()
        tapSomePin()
        XCTAssertTrue(app.buttons["place.create"].waitForExistence(timeout: 10), "Ortsseite kam nicht")
        snapshot("0-ort")
        XCTAssertTrue(app.buttons["place.poster"].exists, "Kein Aushang fuer den Ort")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(app.buttons["map.done"].waitForExistence(timeout: 5))
        snapshot("0-karte")
        app.buttons["map.done"].tap()

        app.tabBars.buttons["Meine Termine"].tap()
        XCTAssertTrue(app.buttons["mine.signIn"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Profil"].tap()
        XCTAssertTrue(element("profile.signedOut").waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Datenschutz"].exists)
        XCTAssertTrue(app.buttons["Nutzungsbedingungen"].exists)
        XCTAssertTrue(app.buttons["Impressum"].exists)
    }

    /// Erster Start: Postleitzahl, Umkreis, Startseite. Dann im Profil eine
    /// zweite Gegend mit Fussball weiter weg.
    func testErsterStartMitPostleitzahl() {
        start(withArea: false)
        let plz = app.textFields["area.postalCode"]
        XCTAssertTrue(plz.waitForExistence(timeout: 10), "Erster Start fragt nicht nach dem Ort")
        snapshot("e1-erster-start")
        plz.tap()
        plz.typeText("00000")
        app.buttons["area.search"].tap()
        XCTAssertTrue(element("area.error").waitForExistence(timeout: 5), "Falsche PLZ ohne Meldung")

        plz.tap()
        plz.typeText(XCUIKeyboardKey.delete.rawValue.repeating(5) + "42697")
        app.buttons["area.search"].tap()
        let place = element("area.place")
        XCTAssertTrue(place.waitForExistence(timeout: 5), "Ort nicht gefunden")
        XCTAssertTrue(place.label.contains("Solingen-Ohligs") || app.staticTexts["Solingen-Ohligs"].exists,
                      "Falscher Ort: \(place.label)")
        app.buttons["10 km"].tap()
        XCTAssertTrue(element("area.map").exists, "Karte mit Umkreis fehlt")
        snapshot("e2-umkreis")
        app.buttons["area.save"].tap()

        XCTAssertTrue(element("nearby.areas").waitForExistence(timeout: 10), "Startseite kam nicht")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS '10 km'")).firstMatch.exists)
        XCTAssertTrue(app.cells.buttons.matching(NSPredicate(format: "label CONTAINS 'dabei'")).firstMatch
            .waitForExistence(timeout: 10), "Keine Termine im Umkreis")
        snapshot("e3-naehe")

        // Zweite Gegend: Arbeit, Fussball bis 20 km
        app.tabBars.buttons["Profil"].tap()
        element("profile.areas").tap()
        element("areas.add").tap()
        let plz2 = app.textFields["area.postalCode"]
        XCTAssertTrue(plz2.waitForExistence(timeout: 5))
        plz2.tap()
        plz2.typeText("42651")
        app.buttons["area.search"].tap()
        let label = app.textFields["area.label"]
        XCTAssertTrue(label.waitForExistence(timeout: 5))
        label.tap()
        label.typeText(XCUIKeyboardKey.delete.rawValue.repeating(20) + "Arbeit\n")
        app.buttons["2 km"].tap()
        // Nur bestimmte Sportarten in dieser Gegend
        app.buttons["Nur bestimmte"].tap()
        element("area.sports").tap()
        let sportSearch = app.searchFields.firstMatch
        XCTAssertTrue(sportSearch.waitForExistence(timeout: 10), "Sportarten kamen nicht")
        sportSearch.tap()
        sportSearch.typeText("Kubb")
        app.buttons["sport.suggest"].tap()
        XCTAssertTrue(element("sport.suggested").waitForExistence(timeout: 10), "Vorschlag nicht angekommen")
        snapshot("e3a-vorschlag")
        app.buttons["Text löschen"].firstMatch.tap()
        sportSearch.typeText("Fuß")
        let football = app.buttons["sport.fussball"]
        XCTAssertTrue(football.waitForExistence(timeout: 10), "Suche findet Fußball nicht")
        football.tap()
        app.buttons["Schließen"].firstMatch.tap()
        app.navigationBars.buttons.element(boundBy: 0).tap()
        snapshot("e4-zweite-gegend")
        scrollTo("area.save").tap()
        XCTAssertTrue(app.staticTexts["Arbeit"].waitForExistence(timeout: 5), "Zweite Gegend fehlt")
        XCTAssertTrue(app.staticTexts["2 km, Fußball"].exists, "Nur Fußball steht nicht dabei")
        snapshot("e5-gegenden")

        // Startseite: Reiter je Gegend, Entfernung gilt fuer die gewaehlte
        app.tabBars.buttons["In der Nähe"].tap()
        let work = app.buttons["nearby.area.Arbeit"]
        XCTAssertTrue(work.waitForExistence(timeout: 5), "Kein Reiter fuer die zweite Gegend")
        work.tap()
        XCTAssertTrue(app.staticTexts["Entfernungen von Arbeit aus."].waitForExistence(timeout: 5))
        snapshot("e6-reiter")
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
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5), "Auswahl der Aktivitaet kam nicht")
        snapshot("3-aktivitaet")
        search.tap()
        search.typeText(text)
        let use = app.buttons["activity.useQuery"]
        XCTAssertTrue(use.waitForExistence(timeout: 5), "Eigene Aktivitaet nicht angeboten")
        use.tap()
        let field = app.textFields["form.customActivity"]
        XCTAssertTrue(field.waitForExistence(timeout: 5), "Feld fuer eigene Aktivitaet fehlt")
        XCTAssertEqual(field.value as? String, text)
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

    private func waitForValue(_ element: XCUIElement, _ value: String, timeout: TimeInterval = 5) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if element.value as? String == value { return true }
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

private extension String {
    func repeating(_ n: Int) -> String { String(repeating: self, count: n) }
}
