# sport2gether — Konzept und Entscheidungsprotokoll

**Stand:** 2026-09-03 · **Status:** Konzept abgestimmt, noch kein Code

Dieses Dokument ist die einzige Quelle der Wahrheit für Ziel, Entscheidungen und
Abgrenzung des Projekts. Jede Änderung am Produkt wird hier eingetragen und muss
vorher gegen die Leitsätze und den Migrationsprüfpunkt laufen.

---

## 1. Ziel

Menschen sollen nicht allein trainieren müssen.

**Erweitert am 2026-11-13 (E23):** Nicht nur Sport, sondern Freizeit
allgemein: Kaffee trinken, Spiele, Kultur, Gebet, Sprachtausch und mehr. Sport
bleibt der Kern, mit dem die App in Ohligs startet.

Über eine Karte sieht jeder, welche frei zugänglichen Sportmöglichkeiten es in
seiner Umgebung gibt und was dort demnächst stattfindet. Wer Lust auf Fußball,
Volleyball oder ein Workout hat, legt einen Termin an und andere sagen zu.

Kurzform des Kernablaufs:

> Karte → Ort → Event → Zusage → Treffen

### 1.1 MVP der iPhone-App, eingefroren

**Ein Satz:** Jemand legt an einem Sportplatz einen Termin an, ein anderer sagt
zu.

**Ein Nutzertyp:** Wer in Solingen-Ohligs Freizeitsport treibt und Mitspieler
sucht. Kein Betreiber, kein Verein, kein Admin in der App.

**Ein Ablauf:** Gegend festlegen → In deiner Nähe → Termin → Anmeldung per
Code → Zusage. Und andersherum: Ort → Termin anlegen. Die Karte gibt es auf
Wunsch über einen Knopf, sie ist nicht der Startbildschirm (E19).

**Drin, weil Apple es verlangt:** Konto löschen in der App, Inhalte melden,
Link zur Datenschutzerklärung.

**Drin seit dem 2026-11-12 (E19):** Gegenden mit Umkreis, für alle oder nur
bestimmte Sportarten, Nachricht bei neuen Terminen in den Gegenden. Dazu auf
Wunsch des Nutzers: Serientermine nach E13 (ohne Erinnerung und ohne Ändern der
ganzen Serie), Ortssuche beim Anlegen, Termin in den Kalender, Suche in den
Aktivitäten mit Vorschlag für fehlende, Aushang mit QR-Code für Termin und Ort
(E17).

**Drin seit dem 2026-11-13 (E21):** Gruppenchat an jedem Termin und jeder
Serie, Folgen von Personen mit „Freunde“ bei Gegenseitigkeit. Wiederholen
wie im Kalender (E13). Vertrauen mit bestätigten Treffen und Abzeichen (E22).
Freizeit statt nur Sport mit Kategorien und Filter (E23), Zielgruppe nach
Geschlecht und Alter (E24).

**Nicht drin, auch wenn der Server es kann:** Orten folgen,
Posteingang in der App, Push, Ort eintragen, Ausstattung korrigieren, Profil mit
Sportarten und Bild, allgemeine Suche nach Terminen. Diese Liste wird während des MVP
**nicht geändert**, außer durch eine Entscheidung wie E19. Neues kommt in den
Ideenspeicher der ROADMAP.md.

**Fertig, wenn:** Ein Freund installiert die App über TestFlight, findet einen
Termin und sagt zu, ohne dass jemand daneben steht und erklärt.

---

## 2. Leitsätze

Diese Sätze stehen über allen Einzelentscheidungen. Wer eine neue Funktion baut,
prüft sie zuerst hiergegen.

### L1 — Die App informiert, sie vergibt nicht

Für frei zugängliche Plätze vergibt die App keine Rechte und sperrt keine
Zeitfenster. Sie zeigt nur, was los ist. Grund: der Betreiber der App besitzt die
Plätze nicht und kann nichts durchsetzen. Ein Versprechen auf Exklusivität würde
täglich von der Wirklichkeit gebrochen.

Ausnahme: bei kostenpflichtigen Plätzen mit echtem Betreiber gilt das nicht.
Dort sind exklusive Zeitfenster richtig, siehe Ausbaustufe 2.

### L2 — Zusammenführen statt trennen

Im Zweifel bringt die App Leute zusammen. Wenn zwei Gruppen zur gleichen Zeit an
den gleichen Platz wollen, ist das kein Konflikt, sondern das beste mögliche
Ergebnis. Jede Funktion wird daran gemessen, ob sie Menschen zusammenbringt.

### L3 — Umzug in einer Nacht muss möglich bleiben

Der Wechsel von der fertigen Plattform auf eigene Infrastruktur muss jederzeit
als geplante Nachtaktion durchführbar sein, ohne einen einzigen Nutzerdatensatz
zu verlieren. Details und Prüfliste in Abschnitt 7.

### L4 — Keine Bewegungsprofile

Es werden Orte und Events gespeichert, niemals Aufenthaltsorte von Personen.
Die Ortung dient ausschließlich dazu, die Karte zu zentrieren, und wird nicht
gespeichert.

### L5 — Lesen ist frei

Karte, Orte und Events sind ohne Anmeldung sichtbar. Das ist gleichzeitig der
Wachstumskanal über geteilte Links und QR-Codes und die Voraussetzung dafür, dass
Suchmaschinen die Seiten finden.

---

## 3. Entscheidungen

Chronologisch nummeriert. Jede Entscheidung nennt die Begründung, damit man
später weiß, ob der Grund noch gilt.

### E1 — Startgebiet: Solingen-Ohligs

Erst offene Beta in einem Stadtteil, mittelfristig global.

**Begründung:** Der Wert für den Nutzer ist der Satz "diese Woche passiert etwas
in meiner Nähe". Zwanzig Events über eine ganze Stadt verteilt erzeugen diesen
Satz nirgends, dieselben zwanzig an vier Plätzen in einem Viertel für alle.
Dichte schlägt Reichweite.

Die Plätze werden trotzdem für die ganze Region importiert. Nur die Anstrengung
konzentriert sich auf das kleine Gebiet.

### E2 — Ortsdaten: Hybrid aus OSM-Import und Nutzereingabe

Grundbestand aus OpenStreetMap, dazu können Nutzer beliebige eigene Orte anlegen,
auch dort, wo OSM nichts kennt. Beispiel: eine Flussstelle zum Schwimmen oder eine
Wiese.

**Begründung:** Live-Abfragen gegen die Overpass API scheiden aus. Die
öffentlichen Server sind begrenzt, langsam, und ihre Nutzungsregeln verbieten den
Dauerbetrieb einer Consumer-App. Vor allem aber müssen an jedem Ort eigene Daten
hängen: Events, Fotos, Abos.

### E3 — Kein Verifizierungs-Lebenszyklus in Version 1

Ein Ort ist ein Punkt mit Namen und einer Liste von Ausstattung. Keine Zustände
wie "unbestätigt" oder "beliebt".

**Bewusst akzeptierte Lücke:** Jeder kann Orte anlegen, es gibt keinen Schutz
gegen jemanden, der die Karte mit Unsinn füllt. Annahme: passiert am Anfang nicht.

### E4 — Ausstattung ist eine feste Liste, die Aktivität im Event ist frei

Ein **Ort** beschreibt, was dort steht: Fußballplatz, Volleyballfeld,
Outdoor-Gym, Skateanlage, Spielplatz, Wiese.

Ein **Event** beschreibt, was tatsächlich gemacht wird, und ist **nicht** an die
Ausstattung gebunden. Yoga auf dem Fußballplatz und Bierpong auf der Wiese müssen
möglich sein.

**Begründung für die feste Liste bei der Ausstattung:** Freitext zerstört die
Filterbarkeit sofort. Fußball, Fussball, Soccer und Kicken wären vier
verschiedene Werte. Beim OSM-Import braucht es ohnehin eine feste Zuordnung.
Fehlt etwas, wird es zentral ergänzt und wirkt sofort für alle.

Startliste: Fußball, Basketball, Volleyball, Beachvolleyball, Tennis,
Tischtennis, Badminton, Handball, Skaten, BMX, Outdoor-Gym und Calisthenics,
Laufen, Bouldern und Klettern, Schwimmen, Radfahren, Yoga, Boule, Frisbee,
Parkour, Spielplatz, Wiese.

Die Liste muss ausdrücklich auch Naturorte abdecken, nicht nur gebaute Anlagen.

**Ergänzung vom 2026-09-04:** Es sind zwei feste Listen geworden, weil "was
steht da" und "was tut man" nicht dasselbe sind. Joggen, Mountainbiken oder
Wandern haben kein Bauwerk, sind aber Aktivitäten, für die man sich verabredet.

- **Ausstattung** (Ort): wie oben, dazu Treffpunkt und Laufstrecke für Sport
  ohne Bauwerk, sowie die kostenpflichtigen Typen Schwimmbad, Fitnessstudio,
  Golfplatz, Minigolf, Bowling, Eisbahn, Tanzfläche für E5.
- **Aktivität** (Profil und Termin): die Ausstattungsliste plus Joggen,
  Walking, Wandern, Mountainbiken, Inlineskaten, Fitness, SUP, Spikeball,
  Slackline, Tanzen, Golf, Bowling, Eislaufen.

Beide bleiben fest. Nutzer können fehlende Einträge vorschlagen, ergänzt wird
zentral. Die Listen stehen in `src/lib/activities.ts`.

### E5 — Bezahlplätze sichtbar, aber ohne Buchung

Version 1 zeigt kostenpflichtige Plätze mit Preisinfo und einem Link zum
Betreiber. Die Buchung passiert außerhalb der App.

**Pflicht dabei:** Jeder Klick nach außen wird gezählt. Ohne diese Zahl gibt es
später kein Argument gegenüber Betreibern, sondern nur eine Behauptung.

**Begründung:** Ein Buchungsportal ist ein zweiseitiger Marktplatz und
funktioniert erst, wenn beide Seiten da sind. Kein Betreiber schließt sich an,
solange es keine Nutzer gibt. Dazu kämen Zahlungsdienstleister,
Identitätsprüfung, Auszahlungen, Storno und Haftungsfragen, alles Monate Arbeit
vor dem ersten Euro. Siehe Ausbaustufe 2.

### E6 — Öffentliche Events plus private per Einladungslink, kein Freundes-System

Öffentliche Events stehen auf der Karte. Private Events sind nur über einen
geteilten Link erreichbar. Es gibt keine Freundschaftsanfragen und keine
Freundesliste.

**Begründung:** Ein Freundesgraph zieht Anfragen, Annehmen, Entfernen,
Blockieren und Sichtbarkeitsregeln nach sich und ist totes Gewicht, solange
niemand Freunde in der App hat. Der Einladungslink erledigt den Anwendungsfall
besser, weil der Freundeskreis bereits in einer WhatsApp-Gruppe existiert.
Derselbe Link ist der wichtigste Wachstumskanal.

**Ergänzung vom 2026-09-04:** Gewünscht ist, dass man benachrichtigt wird, wenn
eine bestimmte Person zusagt oder einen Termin anlegt, in beide Richtungen und
freiwillig. Der leichteste Weg dahin ist **Folgen** ohne Bestätigung, wie bei
Instagram, nicht Freundschaft mit Anfrage. Folgen ist eine Zeile in der
Datenbank und eine Regel im Benachrichtigungssystem. Es kommt deshalb mit den
Abos in Version 0.5. Gegenseitiges Folgen kann später als "Freunde" angezeigt
werden, ohne dass etwas Neues gebaut werden muss.

### E7 — Lesen ohne Konto, Mitmachen mit Konto

Anmeldung per Magic Link über E-Mail, dazu Anmeldung mit Apple und mit Google.
Kein Passwort. Konto nötig für: zusagen, Event anlegen, Ort anlegen,
kommentieren, abonnieren.

**Begründung:** Eine Registrierungsmaske auf einem geteilten Link kostet die
Hälfte der Leute. Gastteilnahme ohne Konto scheidet aus, weil Gäste keine
Identität haben: man kann sie nicht über eine Absage informieren und nicht
verhindern, dass sich derselbe Mensch fünfmal auf die Warteliste setzt.
Die Apple-Anmeldung wird ohnehin gebraucht, sobald die iOS-App kommt.

### E8 — Abos sind frei kombinierbar

Ein Abo besteht aus einem Gebiet und einer Auswahl von Aktivitäten. Das Gebiet ist
entweder ein einzelner Platz oder ein Umkreis um einen Punkt. Jeder Nutzer legt
beliebig viele Abos an und schaltet sie einzeln ab.

Beispiel: Wer nur noch Fußball an einem bestimmten Platz will, löscht die anderen
Abos und behält dieses eine.

**Kanal:** In Version 1 E-Mail. Web-Push funktioniert auf Android direkt im
Browser, auf dem iPhone nur nach Hinzufügen zum Homebildschirm. Echte
Push-Nachrichten kommen mit den nativen Apps.

**Risiko:** In einer leeren App ist jede Benachrichtigung interessant, in einer
vollen wird dieselbe zur Belästigung. Der Filter muss von Anfang an scharf sein.

### E9 — Web zuerst, native Apps später mit geteilter Logik

Version 1 ist eine responsive Webanwendung, die auf iPhone, MacBook und PC gut
funktioniert. Wenn sie läuft, folgen eigene Apps für iOS und Android.

Geteilt werden Schnittstelle, Datentypen, Prüfregeln und Rechtelogik. Nicht
geteilt wird die Oberfläche.

**Begründung gegen einen gemeinsamen Codebestand für alles:** Solche Ansätze
liefern im Browser eine nachgeladene App statt fertiger Seiten, was der
Auffindbarkeit über Suchmaschinen aus L5 widerspricht. Und der Kartencode, also
das größte Stück Oberfläche, lässt sich ohnehin nicht teilen, weil die
Kartenbibliothek für Browser und die für native Apps verschiedene Bibliotheken
sind. Der Ansatz verspricht damit etwas, das er nicht liefert.

Die Webanwendung wird zusätzlich als installierbare Web-App ausgelegt. Das kostet
wenig und gibt auf Android schon vor den Store-Apps Push und ein Symbol auf dem
Homebildschirm.

### E10 — Fertige Plattform zum Start, portabel verdrahtet

Supabase liefert Postgres mit PostGIS und die Anmeldung. Region Frankfurt, damit
die Daten in der EU liegen.

**Begründung:** Ein eigener Server kostet wenige Euro im Monat, das ist nicht das
Problem. Teuer ist die Zeit für Sicherungen, Wiederherstellung, Aktualisierungen,
Zertifikate, Überwachung und Auslieferung. Genau in der Phase, in der die App
wöchentlich umgebaut wird, ist Zeit das Knappste.

**Offen benannter Kompromiss:** Supabase und Vercel sind amerikanische
Unternehmen, auch wenn die Daten in der EU liegen. Für eine regionale Beta ohne
Zahlungsverkehr ist das mit einem Auftragsverarbeitungsvertrag vertretbar. Vor
dem Schritt zum Buchungsportal ist das neu zu bewerten.

### E11 — Kommentarstrang pro Event

Alle Teilnehmer sehen alle Beiträge, chronologisch, mit Benachrichtigung.
Kein Echtzeit-Chat, keine Direktnachrichten zwischen Nutzern.

**Begründung:** "Ich komme zehn Minuten später", "bringt jemand einen Ball mit",
"es regnet, fällt das aus" entstehen bei jedem echten Termin. Gibt es dafür
keinen Ort in der App, wechseln alle nach WhatsApp und die App ist nur noch ein
Kalendereintrag. Direktnachrichten zwischen Fremden ziehen sofort
Belästigungsfälle nach sich und brauchen Melden, Blockieren und jemanden, der
sich das ansieht.

**Pflicht:** Sobald Nutzer Text schreiben können, braucht es eine Meldefunktion
und die Möglichkeit, einen Beitrag zu löschen. Nicht optional.

### E12 — Optionales Teilnehmerlimit mit automatischer Warteliste

Der Ersteller kann eine Höchstzahl setzen. Ist sie erreicht, landen weitere
Zusagen auf der Warteliste. Sagt jemand ab, rückt der Nächste **automatisch** nach
und wird sofort benachrichtigt.

Das Limit bleibt optional, für Laufen oder Yoga auf der Wiese ist es sinnlos.

**Begründung für das automatische Nachrücken:** Von Hand gepflegte Wartelisten
werden nicht gepflegt. Wer nachrückt, muss es sofort erfahren, sonst zu spät.

Dazu gehört: Der Ersteller kann ein Event absagen, dann werden alle Zusagen
informiert. Ein Event verschwindet nach dem Termin nicht, sondern bleibt am Ort
sichtbar.

### E13 — Echte Serientermine

Der feste Dienstag um neunzehn Uhr am Stammplatz wird automatisch erzeugt.

- Eine **Serie** ist ein eigenes Objekt mit Ort, Aktivität, Wochentag, Uhrzeit,
  Dauer, Teilnehmerzahl und Beschreibung. **Ergänzt am 2026-11-13:** Wiederholen
  geht wie im Apple-Kalender: täglich, wöchentlich, monatlich, jährlich, alle N
  Einheiten, wöchentlich an mehreren Wochentagen („Jeden Montag und Dienstag“),
  monatlich am gleichen Tag oder am n-ten oder letzten Wochentag („Jeden
  ersten Samstag im Monat“), optional mit Ende. Bei mehreren Wochentagen stehen
  die Termine einer Woche im Voraus fest. Es bleibt eine Serie mit einem
  Gruppenchat (E21). Der erste Termin passt immer zur Regel, Wochentag und Tag
  im Monat kommen von ihm.
- Die Serie erzeugt **immer nur die nächsten zwei Termine im Voraus**, nicht
  hundert. Jeder erzeugte Termin ist ein normales Event mit eigener Zusagenliste,
  eigener Warteliste und eigenem Kommentarstrang. E11 und E12 gelten unverändert.
- **Änderungen machen bestehende Zusagen ungültig.** Wer zugesagt hatte, wird
  benachrichtigt und muss neu zusagen. Änderungen wirken nur auf noch nicht
  stattgefundene Termine.
- **Wunschzahl** ist ein optionales Feld und nur ein Ziel. Termine fallen
  deswegen **nicht** aus. Zu zweit statt zu fünft kann man sich trotzdem
  treffen. Geändert am 2026-09-04, vorher stand hier eine Mindestzahl mit
  automatischer Absage.
- **Erinnerung** geht automatisch raus, standardmäßig zwei Tage vorher, an alle
  Teilnehmer des letzten Termins und an alle Abonnenten des Platzes.
- **Zusagefrist** ist optional und standardmäßig aus. Sie sperrt nicht hart: wenn
  am Dienstagmittag der zehnte Mann fehlt, soll er noch mitmachen können.
- **Einzelnen Termin absagen** und **Serie beenden** sind zwei getrennte Aktionen.
- **Selbstpause:** Hat die Serie zwei Termine hintereinander null Zusagen,
  pausiert sie automatisch und verschwindet von der Karte. Der Ersteller kann sie
  mit einem Tipp wieder starten.

**Begründung der Selbstpause:** Verwaiste Serien sind die größte Gefahr für die
Glaubwürdigkeit. Ein Bolzplatz, an dem seit Monaten ein Fußballspiel steht, zu dem
niemand kommt, zerstört genau die Verlässlichkeit, die das Produkt verkaufen soll.

### E14 — Konfliktanzeige statt Zeitfenstersperre

Wer ein Event anlegt, das sich zeitlich mit einem bestehenden auf derselben
Anlage überschneidet, bekommt einen Hinweis in der Art: "Hier spielen um neunzehn
Uhr schon sechs Leute Fußball. Anschließen oder eigenen Termin anlegen?"

Anschließen ist ein Fingertipp. Trotzdem anlegen ist erlaubt.

**Die Sichtbarkeit geht in beide Richtungen.** Legt eine zweite Gruppe an, sieht
auch die erste das, samt Personenzahl. Beide können sich vorher im
Kommentarstrang absprechen.

Der Hinweistext zielt aufs Teilen, nicht aufs Ausweichen. Siehe L1 und L2.

### E15 — Profil: Name und Sportarten, Bild freiwillig

Version 1: Anzeigename, Sportarten, optional ein Bild und ein kurzer Text.

**Ausdrücklich nicht:** Spielstärke, Bewertungen durch andere Nutzer.
**Geändert am 2026-11-13 durch E22:** positive Abzeichen nach einem
gemeinsamen Termin und bestätigte Treffen, keine negativen Bewertungen.

**Begründung:** Das Profil hat eine Aufgabe, nämlich die Entscheidung zu
ermöglichen, ob man mit dieser Person zwei Stunden auf einem Platz verbringen
will. Eine Niveauangabe schreckt genau die Unsicheren ab, die sonst allein
trainieren würden, und Selbsteinschätzung funktioniert nicht. Öffentliche
Bewertungen von Privatpersonen sind eine Moderationslawine und rechtlich heikel.

Alter und Spielstärke können später als **freiwillige** Felder dazukommen.

### E16 — Mindestalter 16 in den Nutzungsbedingungen

Kein Feld, keine Abfrage, keine Prüfung. Nur ein Satz in den
Nutzungsbedingungen.

**Begründung:** Die App verabredet fremde Menschen an realen Orten. Wenn etwas
schiefgeht, ist die Frage nicht, ob das Alter geprüft wurde, sondern ob
Minderjährige ausdrücklich eingeladen wurden. Dazu sind Verträge mit unter
Achtzehnjährigen in Deutschland ohne Zustimmung der Eltern nur eingeschränkt
wirksam. Die Regel schließt niemanden technisch aus, sie klärt nur die Position
des Betreibers.

**Vor dem öffentlichen Start:** Nutzungsbedingungen, Datenschutzerklärung und
Impressum von einem Anwalt prüfen lassen.

### E17 — Kaltstart über eigenes Umfeld, bestehende Gruppen und QR-Codes am Platz

Reihenfolge: erst eigene Termine mit dem eigenen Umfeld, dann gezielt bestehende
Gruppen ansprechen, dann QR-Codes an den Plätzen selbst anbringen. **Keine
bezahlte Werbung am Anfang.**

**Begründung gegen Werbung:** Werbung auf eine leere App zu schalten heißt, für
jeden Klick zu zahlen, der zu einer Enttäuschung führt. Diese Leute kommen kein
zweites Mal wieder.

Der QR-Code am Platz erreicht Menschen genau an dem Ort und in dem Moment, in dem
sie ohnehin ans Spielen denken. Daraus folgen drei Anforderungen:

1. Jeder Ort hat eine feste öffentliche Adresse. Der Code zeigt auf die Seite
   genau dieses Platzes, nicht auf die Startseite.
2. Diese Seite muss ohne Anmeldung etwas wert sein: was gibt es hier, was steht
   an, und zwei Knöpfe für Termin anlegen und Platz abonnieren. Die Anmeldung
   kommt erst beim Drücken.
3. Der Code lässt sich zu jedem Platz in der App erzeugen und drucken.

**Ergänzt am 2026-11-13: Aushang auch für Termine.** Nicht jeder Termin findet
an einem Platz statt, und wer Leute sucht, hängt den Termin dort aus, wo sie
sind, etwa am schwarzen Brett im Fitnessstudio. Deshalb erzeugt die App zu
jedem Termin und zu jedem Platz ein A4-Blatt mit QR-Code als PDF, zum Drucken
oder Teilen. Der Code zeigt immer auf die Webseite, die ohne Anmeldung etwas
wert ist (Punkt 2). Sobald die App im App Store ist, öffnen dieselben Adressen
die App, der gedruckte Code muss sich dafür nicht ändern.

- **Serien:** Ein Aushang hängt wochenlang. Der Code einer laufenden Serie
  zeigt deshalb auf ihre feste Adresse `/serie/<id>`, die immer zum laufenden
  oder nächsten Termin führt. Ist die Serie beendet, landet man beim letzten
  Termin, der sagt, was los ist.
- **Nur mit Link (E20):** Einen Aushang darf nur machen, wer den Termin angelegt
  hat, mit dem Hinweis, dass ihn dann jeder öffnen kann, der den Aushang sieht.
- **Treffpunkte** bekommen keinen eigenen Aushang, nur ihre Termine.
- Die App erinnert daran, vorher um Erlaubnis zu fragen.

**Hinweis:** Plakate an fremden Zäunen und Laternen sind je nach Kommune
genehmigungspflichtig.

### E18 — iPhone-App jetzt, nicht erst nach dem Web

Ändert E9 in der Reihenfolge, nicht im Aufbau. Die iPhone-App wird jetzt
gebaut, als SwiftUI-App im Ordner `ios/`. Sie spricht nur mit dem eigenen
Server über `/api/v1`, nie mit der Datenbank. Prüfregeln und Rechte bleiben auf
dem Server (Abschnitt 7, Regel 5), deshalb braucht es keine Regeln in der
Datenbank selbst.

**Begründung:** Die Leute, die mitspielen sollen, wollen eine App auf dem
iPhone, keine Webseite. Und über TestFlight lässt sich mit Freunden echter
testen als über einen Link.

Die Webseite bleibt: Sie ist das Ziel der QR-Codes am Platz (E17) und der Weg
über Suchmaschinen (L5). Der Server unter der Webseite ist derselbe, den die
App nutzt.

**Bauweise:** In senkrechten Scheiben. Jede Scheibe geht durch alle Schichten,
von der Datenbank bis zum Knopf, und ist danach auf dem iPhone ausprobierbar.
Nicht erst alle Schnittstellen und dann alle Bildschirme. Die erste, noch
hässliche Version geht so früh wie möglich auf TestFlight, weil Signieren und
Hochladen immer länger dauern als erwartet.

**Kosten:** Apple-Entwicklerkonto 99 USD im Jahr, Pflicht für TestFlight.

### E19 — Die App beginnt mit der eigenen Gegend, nicht mit der Karte

Entschieden am 2026-11-12, ändert 1.1. Beim ersten Start legt man eine Gegend
fest, per Postleitzahl oder einmal per Standort, mit Umkreis. Weitere Gegenden
(Arbeit) kommen im Profil dazu, höchstens fünf. Je Gegend wählt man alle
Sportarten oder nur bestimmte („nur Fußball und Tennis“). **Geändert am
2026-11-13** auf Wunsch des Nutzers: Vorher gab es Lieblingssportarten mit
größerem Umkreis („alles bis 5 km, Fußball bis 20 km“), das braucht es nicht.
Die Startseite zeigt die kommenden Termine aus allen Gegenden mit Entfernung.
Die Karte öffnet sich über einen Knopf oben rechts, mit dem Umkreis als Kreis.
Wer angemeldet ist, bekommt bei neuen Terminen in seinen Gegenden eine
Nachricht; dafür werden die Gegenden als Umkreis-Abos (E8) gespeichert.

**Begründung:** Man wohnt an einem Ort und arbeitet vielleicht an einem
zweiten. Was 400 km entfernt passiert, interessiert nicht. Eine Karte als
Startbildschirm zeigt vor allem graue Punkte, die Liste zeigt sofort, was los
ist. Dichte schlägt Reichweite (E1) gilt auch für den Bildschirm.

**L4 bleibt gewahrt:** Der Ort ist selbst gewählt und fest, es gibt keine
Ortung im Hintergrund. Der Standort wird nur auf Knopfdruck einmal bestimmt,
grob auf einen Kilometer, und der Punkt wird auf zwei Nachkommastellen
gerundet, auf dem iPhone wie auf dem Server. Auf dem Server liegt er nur, wenn
man angemeldet ist und Nachrichten will; schaltet man sie ab, wird er gelöscht.

### E20 — Treffpunkt frei wählen, Einladen per Link

Entschieden am 2026-11-12. Ein Termin braucht keinen Sportplatz: Man tippt
irgendwo auf die Karte oder sucht eine Adresse und gibt dem Treffpunkt einen
Namen („Wiese am Weiher“, „Bei Luca“). Ein Treffpunkt ist kein Ort im Sinne von
E2: Er erscheint nicht auf der Karte aller Orte, nicht in der Suche und nicht in
der Sitemap, nur über seine Termine. Die Sportplätze lassen sich beim Anlegen
ausblenden. Termine „nur mit Einladungslink“ (E6) gibt es jetzt auch in der
App, mit einem Knopf „Einladen“, der den Link teilt.

**Begründung:** Viele Treffen finden nicht an einer Anlage statt, sondern auf
einer Wiese, an einer Straßenecke oder bei jemandem zu Hause. Wer dafür erst
einen Sportplatz anlegen müsste, füllt die Karte mit Unsinn (E3) oder legt gar
nichts an. Für Treffen in einer Wohnung wäre die Adresse auf der öffentlichen
Karte gefährlich, deshalb weist die App dort auf „nur mit Einladungslink“ hin.

### E21 — Der Termin ist die Gruppe, Chat in der Gruppe, Folgen in der App

Entschieden am 2026-11-13 auf Wunsch des Nutzers nach Gruppen, Folgen und
Chatten. Ändert 1.1 und präzisiert E11, ändert E6 und E11 im Kern nicht.

- **Gruppe:** Es gibt keine eigenen Gruppen mit Mitgliederverwaltung. Die
  Gruppe ist der Termin: wer zugesagt hat oder auf der Warteliste steht, und
  wer ihn angelegt hat. Bei einer Serie (E13) ist es die Serie: dabei ist, wer
  bei irgendeinem ihrer Termine zugesagt hat. Eine Serie wie „Jeden Dienstag
  Kicken“ ist damit die feste Gruppe.
- **Gruppenchat:** Der Kommentarstrang aus E11 heißt in der App „Gruppenchat“
  und sieht aus wie ein Chat. Nur die Gruppe liest und schreibt mit, alle
  anderen sehen nur die Zahl der Nachrichten. Bei einer Serie gehört der Chat
  der Serie und bleibt über alle Wochen derselbe. Die App fragt alle paar
  Sekunden nach, solange der Chat offen ist. Ein Echtzeitdienst eines Anbieters
  wird dafür nicht benutzt (Abschnitt 7).
- **Löschen und Melden** (E11, Pflicht): Löschen darf, wer geschrieben hat, wer
  den Termin angelegt hat, und der Admin. Melden geht an jeder Nachricht.
- **Benachrichtigung:** Bis es Push gibt (Apple-Konto, siehe Roadmap), zeigt
  die App neue Nachrichten als Zahl am Tab „Meine Termine“ und am Termin. Keine
  E-Mail je Nachricht, das wäre bei einem lebhaften Chat Spam.
- **Folgen** (E6) kommt in die App, ohne Anfrage. Ein Tipp auf einen Namen
  öffnet die Person mit „Folgen“. Folgen sich zwei gegenseitig, zeigt die App
  sie als „Freunde“. Im Profil stehen „Du folgst“ und „Folgen dir“.
- **Weiter ausgeschlossen:** Direktnachrichten zwischen zwei Personen, eigene
  Gruppen mit Verwaltung, Freundschaftsanfragen.

**Begründung:** Der Wunsch hinter „Gruppen“ ist, mit den Leuten zu reden, mit
denen man spielt, ohne nach WhatsApp zu wechseln. Das leistet der Chat am
Termin, und bei Serien entsteht die feste Gruppe von selbst. Eigene Gruppen
bräuchten Verwaltung, Rauswerfen, Austreten und Sichtbarkeitsregeln, lauter
Gewicht ohne Nutzerdichte (wie beim Freundes-System in E6). Ohne
Direktnachrichten kann kein Fremder jemanden privat anschreiben, das bleibt der
Schutz aus E11 und Abschnitt 10.

**Vor dem App Store offen:** Apple verlangt bei Inhalten von Nutzern auch,
dass man andere Nutzer blockieren kann (steht in der Roadmap unter 1.0). Die
Datenschutzerklärung muss die Chat-Nachrichten nennen.


### E22 — Vertrauen nach dem Prinzip Kleinanzeigen, nur positiv

Entschieden am 2026-11-13 auf Wunsch des Nutzers. Ändert E15 und die Zeile
„Bewertungen von Nutzern“ unter den Nicht-Zielen.

- **Mitglied seit** steht bei jeder Person.
- **Wer war da?** Nach dem Termin hakt die Person, die ihn angelegt hat, ab,
  wer gekommen ist. Daraus entstehen im Profil „8 bestätigte Treffen“ und
  „Zuverlässig: 8 von 9 wahrgenommen“. Wer allein da war, hat kein Treffen.
  Ob jemand da war, sieht beim Termin nur die Person, die ihn angelegt hat.
- **Daumen hoch:** Wer zusammen da war, kann sich Abzeichen geben:
  zuverlässig, freundlich, pünktlich. Im Profil steht nur die Zahl, nicht von
  wem. Kein Freitext, keine Sterne, nichts Negatives.
- **Schlechte Erfahrungen** gehen über Melden an den Betreiber, nicht
  öffentlich.
- Bestätigen und Abzeichen gehen nur nach dem Termin, bis 30 Tage danach,
  nicht bei abgesagten Terminen.

**Begründung:** Wer einen Termin anlegt, will wissen, wer da kommt. Das
Prinzip von Kleinanzeigen (Mitglied seit, Zufriedenheit nach einem echten
Geschäft) überträgt sich: bewertet wird nur nach einem echten Treffen. Negative
öffentliche Bewertungen von Privatpersonen bleiben weg, weil sie rechtlich
heikel sind (Persönlichkeitsrecht), Racheaktionen anziehen und jemanden
bräuchten, der Streitfälle prüft. Ein neues Konto zur Umgehung bringt nichts,
denn es fängt bei null an und steht als „Neu dabei“ da.

**Noch offen:** Teilnehmer aus dem eigenen Termin entfernen und Nutzer
blockieren (Apple verlangt Blockieren bei Inhalten von Nutzern), später die
freiwillige Prüfung mit Ausweis aus Abschnitt 10.

### E23 — Freizeit statt nur Sport, mit Kategorien und Filter

Entschieden am 2026-11-13 auf Wunsch des Nutzers, nach dem Vergleich mit
Nomadtable. Erweitert das Ziel (Abschnitt 1) und E4.

- **Kategorien:** Sport, Kaffee und Essen, Spiele, Kultur und Ausgehen,
  Draußen, Glaube, Sprachen und Lernen, Kreativ und Musik, Familie und Kinder.
  Die feste Liste der Aktivitäten (E4) wächst um Kaffee, Brettspiele, Kino,
  Gebet, Sprachtausch, Gassi gehen und andere. Jede Aktivität gehört zu genau
  einer Kategorie. Eine frei eingetragene Aktivität bekommt beim Anlegen ihre
  Art, sonst „Sonstiges“.
- **Filter:** Je Gegend „Alles“ oder nur bestimmte Kategorien und
  Aktivitäten („Kaffee und Essen“ und Fußball). Das gilt für die Startseite und
  für Nachrichten. Auf der Startseite gibt es dazu eine Filterleiste nach
  Kategorie.
- **Orte:** Für Cafés, Gemeindehäuser oder Bibliotheken gibt es keine eigene
  Datenbank. Beim Anlegen findet die Suche sie über die Kartensuche von Apple
  und macht daraus einen Treffpunkt (E20). Die Karte der Sportplätze bleibt,
  wie sie ist.

**Begründung:** Gerade am Anfang gibt es in einer Gegend wenige Sporttermine.
Kaffee, Spiele oder ein Spaziergang machen die Startseite voller, ohne dass
die Bauart sich ändert: Termin, Zusage, Gruppenchat, Serie, Vertrauen.

**Markt:** Für Freizeit allgemein gibt es im deutschsprachigen Raum schon große
Apps (GemeinsamErleben, Meet5, Spontacts, Meetup). Abgrenzung: feste Gruppen
über Serien, Vertrauen aus echten Treffen, keine Privatnachrichten, Aushänge
vor Ort, Sportplätze als Kern.

**Name:** „trovafit“ passt zu Freizeit allgemein nicht mehr gut. Ein neuer Name
wird gesucht (Entscheidung des Nutzers), er steht nur in `src/lib/brand.ts`
und `ios/project.yml`.

**Rechtlich prüfen lassen:** Wer bei „Gebet und Andacht“ zusagt, gibt damit
womöglich seine Religion preis. Das ist nach Art. 9 DSGVO eine besondere
Kategorie personenbezogener Daten. Wie die Datenschutzerklärung damit umgeht,
muss ein Anwalt klären.

### E24 — Zielgruppe nach Geschlecht und Alter

Entschieden am 2026-11-13 auf Wunsch des Nutzers.

- Wer einen Termin anlegt, kann ihn auf Geschlechter (Frauen, Männer, divers)
  und ein Alter (von, bis, ab 16) beschränken, etwa „Nur für Frauen, 25 bis
  40 Jahre“. Ohne Auswahl ist er für alle.
- Geschlecht und Geburtsjahr gibt jeder **freiwillig** im Profil unter „Über
  dich“ an. Andere sehen sie nicht, sie dienen nur dieser Prüfung. Sie werden
  nicht geprüft. Ein Geburtsjahr unter 16 Jahren lehnt die App ab (E16).
- Wer nicht passt, sieht den Termin mit der Zielgruppe, kann aber nicht
  zusagen und erfährt, warum oder was im Profil fehlt. Wer anlegt, muss selbst
  passen. Serien übernehmen die Zielgruppe.
- Die Prüfung gilt in der App und auf der Webseite gleich.

**Begründung:** Frauen wollen sich oft lieber unter Frauen treffen, Ältere
unter Gleichaltrigen. Das senkt die Hürde, zu Fremden zu gehen, und ist bei
Nomadtable eine der wichtigsten Sicherheitsfunktionen.

**Grenzen:** Ohne Ausweisprüfung (Abschnitt 10) kann jemand falsche Angaben
machen. Die Zielgruppe ist eine Einladung, kein Schutz. Ob der Ausschluss nach
Geschlecht bei privaten Freizeittreffen rechtlich unproblematisch ist und wie
die Datenschutzerklärung Geschlecht und Geburtsjahr nennt, muss ein Anwalt
prüfen.
---

## 4. Technischer Stack

| Baustein | Wahl | Anmerkung |
|---|---|---|
| Oberfläche | Next.js mit TypeScript | Server-gerenderte Seiten für Orte und Events |
| Hosting | Vercel | Kostenlos nur nicht-kommerziell, siehe unten |
| Datenbank | Postgres mit PostGIS über Supabase | Region Frankfurt |
| Anmeldung | Supabase Auth | Magic Link, Apple, Google |
| Karte | MapLibre | Quelloffen, keine Anbieterbindung |
| Kartenbilder | OpenFreeMap zum Start | **Ist eine einzige Einstellung in der .env** |
| Datenbank lokal | PGlite aus `./.data` | Echtes Postgres ohne Installation |
| E-Mail-Versand | noch offen | Für Magic Links und Benachrichtigungen |

**Änderung gegenüber der ersten Fassung:** Als Kartenquelle ist jetzt
OpenFreeMap voreingestellt statt MapTiler. Der Grund ist die Grenze von 5.000
Kartenaufrufen im Monat, die für eine Beta knapp ist, und die Auflage, dass die
kostenlose Stufe nur privat genutzt werden darf. OpenFreeMap braucht keinen
Schlüssel und kennt kein Sitzungslimit. MapTiler bleibt eine Zeile in der `.env`
entfernt.

### Kosten und ihre Grenzen

| Dienst | Kostenlos bis | Danach |
|---|---|---|
| MapTiler | 5.000 Kartenaufrufe pro Monat | 30 USD pro Monat für 25.000 |
| Selbst gehostete Kacheln über Protomaps | praktisch unbegrenzt | rund 5 USD pro Monat |
| Supabase | 500 MB Datenbank, 50.000 aktive Nutzer | 25 USD pro Monat |
| Vercel | nur nicht-kommerzielle Nutzung | 20 USD pro Monat |

Bei MapTiler zählt eine Sitzung, nicht eine Kachel. Eine Sitzung ist ein
Seitenaufruf mit Karte; Zoomen und Verschieben kosten nichts extra, erst ein
Neuladen startet eine neue Sitzung. 5.000 im Monat sind rund 160 am Tag.

**Zwei Fallen, die man kennen muss:**

1. Die kostenlosen Stufen bei MapTiler und Vercel gelten ausdrücklich nur für
   private, nicht-kommerzielle Nutzung. Ab der ersten Einnahme muss bei beiden
   bezahlt werden, zusammen rund 50 USD im Monat.
2. Supabase pausiert kostenlose Projekte nach einer Woche ohne Zugriff. In der
   stillen Bauphase relevant, mit echten Nutzern nicht.

Deshalb die Regel bei den Kartenbildern: Die Kartenquelle ist **eine einzige
Einstellung**. Der Wechsel auf selbst gehostete Kacheln ist dann eine Zeile
Arbeit und kein Umbau.

---

## 5. Datenlage im Startgebiet

Erhoben am 2026-09-03 über die Overpass API.

| Kennzahl | Wert |
|---|---|
| Öffentliche Sportstätten in Ohligs/Aufderhöhe/Merscheid | 270 |
| davon mit einem Namen in OSM | 36 |
| Öffentliche Sportstätten in ganz Solingen | 1.099 |
| Objekte in ganz Solingen mit Preisangabe | 1 |

Aufteilung im Startgebiet: 130 Spielfelder, 95 Spielplätze, 17 Sportzentren,
16 Fitnessstationen, 7 Bahnen, 5 Fitnessstudios.

Häufigste Sportarten laut Tag: Tischtennis 36, Fußball 26, Basketball 17,
Tennis 17, Reiten 15, Boule 6, Beachvolleyball 5, Skateboard 4.

**Drei Schlüsse daraus:**

- Die Karte ist am ersten Tag nicht leer. 270 Orte reichen für einen echten Start.
- **Nur 36 von 270 Orten haben einen Namen.** Die App muss selbst einen
  Anzeigenamen erzeugen, etwa aus Typ und nächster Adresse: "Bolzplatz
  Hackhauser Straße". Nutzer dürfen umbenennen.
- **OpenStreetMap weiß praktisch nie, ob ein Platz Geld kostet.** Die
  Bezahlplätze aus E5 müssen von Hand eingetragen werden. Bei einer Handvoll im
  Stadtteil ist das machbar.

Beim Import müssen private Objekte gefiltert werden. In ganz Solingen sind 1.225
Schwimmbecken erfasst, davon ist genau eines öffentlich. Der Rest sind
Gartenpools. Filterregel: `leisure=swimming_pool` ohne `access=yes` verwerfen,
ebenso alles mit `access=private` oder `access=customers`.

### Ein Ort ist eine Anlage, nicht ein OSM-Objekt

Ergänzt am 2026-09-04. OpenStreetMap führt jeden Tennisplatz, jedes
Fitnessgerät und jede Tischtennisplatte als eigenes Objekt. Die TSG Solingen
sind dort zehn Tennisplätze im Abstand von 18 Metern. Das ist in OSM richtig und
darf dort **nicht** gelöscht werden, weil andere diese Daten brauchen. Echte
Doppelungen gibt es in OSM praktisch nicht, in ganz Solingen genau eine.

Für uns ist die Anlage der Ort. Der Import fasst deshalb zusammen, in dieser
Reihenfolge:

1. **Flächen zuerst.** Liegt ein Objekt in einer in OSM gezeichneten
   Geländefläche, gehört es zu dieser Fläche. Gelände sind: Sportanlage,
   Freizeitgelände, Park, Freibad und Schwimmbad, Stadion, Schulgelände,
   Hochschulgelände. Die Fläche wird der Ort, ihr Name der Ortsname, die
   Objekte werden zur Ausstattung mit Stückzahl: "Tennis ×10". Bei
   verschachtelten Flächen gewinnt die kleinste.
2. **Nachbarn danach.** Gleichartige Objekte ohne umgebende Fläche innerhalb
   eines Radius werden ein Sammelort. Der Radius hängt von der Ausstattung ab,
   weil die Anlagen verschieden groß sind: 75 Meter im Regelfall, 100 bei
   Spielplätzen, 120 bei Reitplätzen. Gemessen in Solingen liegen Plätze einer
   Anlage 18 bis 70 Meter auseinander, getrennte Anlagen selten unter 150. Die
   allgemeingültige Regel bleibt das Gelände, der Radius ist der Ersatz, wo
   OSM keine Fläche kennt. Ein Sammelort darf höchstens 200 Meter breit sein,
   sonst wird er mit kleinerem Radius geteilt, damit keine Ketten durch ganze
   Siedlungen entstehen. Zwei Flächen mit demselben Namen näher als 300 Meter
   gelten als eine Anlage.
3. **Unbekanntes wird nie geraten.** Ein Spielfeld mit einer Sportart, die wir
   nicht kennen, wird nicht zum Bolzplatz. Es bleibt draußen, und der Import
   nennt die unbekannten Werte im Bericht. So wurde aus 44 Reitplätzen kein
   Fußball mehr, sondern die Ausstattung "Reitplatz".
   Eine Fitnessstation innerhalb einer Spielplatzfläche ist Spielgerät, kein
   Outdoor-Gym. In Solingen betrifft das 26 von 85 Stationen, fast alle eine
   einzelne Reckstange. Das Gerät bleibt als Detail am Spielplatz sichtbar.
4. **Nachvollziehbar.** Welches OSM-Objekt in welchem Ort aufgegangen ist,
   steht in `place_member`, samt Lage. Termine an aufgegangenen Orten wandern
   auf den Sammelort, die alten Einzelorte werden ausgeblendet, nicht gelöscht.
5. **Sichtbar, ohne Wiederholung.** Die Karte zeigt ab Zoomstufe 15 den Umriss
   der Anlage und **je Sportart ein Symbol** am Schwerpunkt der zugehörigen
   Objekte, mit Stückzahl. Zehn Tennisplätze sind ein Tennissymbol mit "×10".
   Ein Tipp auf den Sammelort öffnet die Sportartwahl, ein Tipp auf ein Symbol
   führt zum selben Ort mit vorgewählter Sportart.
6. **Der Import prüft sich selbst.** Am Ende jedes Laufs steht ein Bericht:
   unbekannte Sportarten mit Häufigkeit, Sammelorte breiter als 200 Meter,
   gleiche Namen unter sichtbaren Orten. Solche Muster sollen auffallen, bevor
   jemand sie auf der Karte findet.

7. **Spielgerät ist kein Outdoor-Gym.** Eine Fitnessstation innerhalb einer
   Spielplatzfläche zählt als Spielgerät. In Solingen betraf das 26 von 85
   Stationen, fast alle eine einzelne Reckstange. Die Stange bleibt als
   Detail sichtbar, das Kartensymbol ist der Spielplatz.
8. **Mehrere Städte.** Der Import lädt Gebiete nacheinander, merkt sich je
   Gebiet ein Rechteck und blendet nur innerhalb dieses Rechtecks aus. Die
   Karte sagt, wenn man außerhalb aller geladenen Gebiete schaut.
9. **Zugänglichkeit statt nur Vorhandensein.** Jeder Ort wird eingestuft:
   öffentlich, Schulhof, Vereinsgelände, kostenpflichtig. Signale sind die
   Geländeart aus OSM, die Tags `club` und `operator:type`, und der Name, denn
   deutsche Sportvereine tragen ihn fast immer ("e.V.", "SV", "Turnverein").
   Die Karte zeigt **standardmäßig nur öffentliche Plätze**. Darum geht es:
   hingehen und spielen, ohne zu fragen. Der Rest ist zuschaltbar.

Warum das Freibad Heide anfangs kein Sammelort war: es ist in OSM ein
`water_park`, und diese Flächenart fehlte in der Liste. Der Radius war nie das
Problem. Die Frage "gehört die Tischtennisplatte zum Bad?" beantwortet die
gezeichnete Fläche, nicht die Entfernung.

| Kennzahl in Solingen | Wert |
|---|---|
| Öffentliche OSM-Objekte | 1.062 |
| davon in Flächen aufgegangen | 474 |
| davon als Nachbarn zusammengefasst | 70 |
| Anlagen mit Einzelobjekten | 129 |
| Orte danach | 674 |

---

## 6. Datenmodell im Entwurf

- **ort** — Punkt, Anzeigename, Quelle (osm oder nutzer), OSM-Kennung, Ausstattung
  als Liste, kostenpflichtig ja/nein, Link zum Betreiber, angelegt von
- **nutzer** — **eigene Kennung**, Anzeigename, Sportarten, Bild, angelegt am,
  Kennung beim Anmeldedienst *als Feld*
- **event** — Ort, Aktivität, Beginn, Dauer, Titel, Beschreibung, Höchstzahl,
  Mindestzahl, öffentlich oder per Link, Ersteller, Serie (optional), Status
- **serie** — Ort, Aktivität, Wochentag, Uhrzeit, Dauer, Vorlagenfelder, aktiv
- **zusage** — Event, Nutzer, Status (zugesagt, abgesagt, Warteliste), Nachricht,
  Zeitpunkt
- **kommentar** — Event, Nutzer, Text, Zeitpunkt
- **abo** — Nutzer, Gebiet (Ort oder Punkt mit Radius), Aktivitäten, aktiv
- **meldung** — Zieltyp, Zielkennung, Melder, Grund, Zeitpunkt, Bearbeitungsstand

Zur eigenen Nutzerkennung siehe L3 und Abschnitt 7. Das ist keine Kleinigkeit,
sondern die Voraussetzung dafür, dass der Anbieterwechsel überhaupt möglich ist.

---

## 7. Migrationsprüfpunkt

Diese Prüfung läuft bei **jeder** neuen Funktion und jeder Änderung. Sie setzt
Leitsatz L3 um.

### Die Falle

Der übliche Stil bei fertigen Plattformen lässt den Browser direkt mit der
Datenbank sprechen und legt die Rechteprüfung als Regeln in die Datenbank. Wer so
baut, hat am Ende keine App mit einer Datenbank dahinter, sondern eine Oberfläche
auf einem Anbieter. Dann gibt es nichts zu migrieren, weil die halbe Anwendung im
Anbieter steckt.

### Die Regeln

1. **Der Browser spricht ausschließlich mit eigenem Servercode.** Nie direkt mit
   Supabase. Der Servercode spricht mit der Datenbank.
2. **Rechteprüfung liegt im eigenen Code**, nicht als Regelwerk in der Datenbank.
3. **Eigene Nutzertabelle mit eigenen Kennungen ab Tag eins.** Die Kennung des
   Anmeldedienstes wird darin nur als Feld mitgeschrieben. Kein einziger
   Datensatz zeigt direkt auf den Anbieter.
4. **Kein anbieterspezifisches Datenbankfeature**, für das es in gewöhnlichem
   Postgres keine Entsprechung gibt.
5. **Datenbankzugriff über einen gewöhnlichen Verbindungsstring.** Der Umzug ist
   dann ein Dump, ein Restore und eine geänderte Adresse.

### Checkliste vor jeder Änderung

- [ ] Spricht dabei irgendetwas im Browser direkt mit dem Anbieter?
- [ ] Wandert Rechtelogik in die Datenbank?
- [ ] Hängt ein neuer Datensatz an einer fremden Kennung statt an unserer eigenen?
- [ ] Wird ein Anbieterfeature benutzt, das gewöhnliches Postgres nicht kann?
- [ ] Geht bei einem Umzug ein Nutzerdatensatz verloren?

Ist eine dieser Fragen mit ja zu beantworten, wird die Änderung so nicht gebaut.

### Was beim Umzug wirklich passieren muss

Die Datenbank ist gewöhnliches Postgres, das ist ein Dump und ein Restore. Der
einzige klebrige Teil sind die Nutzerkonten. Weil es Magic Link, Apple und Google
gibt und keine Passwörter, bedeutet der Umzug, die Konten anhand von
E-Mail-Adresse und Anbieterkennung neu anzulegen, während die eigenen
Nutzerkennungen unverändert bleiben.

---

## 8. Ausbaustufe 2 — Buchungsportal

Mittelfristig, ausdrücklich nicht in Version 1.

Kostenpflichtige Plätze werden direkt in der App buchbar, mit
Transaktionsgebühr zulasten des Betreibers, ähnlich dem Modell von PayPal. Für
alle frei zugänglichen Orte bleibt die Nutzung kostenlos.

**Strategie:** Erst Nachfrage nachweisen, dann Geld verlangen. Die ersten
hundert bis fünfhundert vermittelten Buchungen bringen nichts ein, liefern aber
das Argument gegenüber den Betreibern. Deshalb ist das Zählen der Klicks nach
außen aus E5 Pflicht und keine Kür.

**Hier gilt L1 nicht.** Bei einem Betreiber, der den Platz tatsächlich
kontrolliert, sind exklusive Zeitfenster richtig, weil eine Buchung dort eine
echte Reservierung ist.

**Was dafür nötig wird:** Zahlungsdienstleister im Marktplatzmodell,
Identitätsprüfung je Betreiber, Auszahlungen, Storno- und Erstattungsregeln,
Haftungsklärung, und eine Neubewertung der Datenschutzlage aus E10.

---

## 9. Bewusst nicht in Version 1

Jeder Punkt mit dem Grund, damit die Diskussion nicht von vorn beginnt.

| Weggelassen | Grund |
|---|---|
| Zahlungsabwicklung und Buchung | Zweiseitiger Marktplatz, siehe E5 |
| Zeitfenstersperre auf freien Plätzen | Nicht durchsetzbar, siehe L1 und E14 |
| Freundes-System | Totes Gewicht ohne Nutzerdichte, siehe E6 |
| Echtzeit-Chat und Direktnachrichten | Belästigungsfälle ohne Gegenwert, siehe E11 |
| Negative Bewertungen von Nutzern | Moderationslawine, umgehbar durch neuen Account. Seit E22 gibt es nur positive Abzeichen nach einem gemeinsamen Termin |
| Spielstärke im Profil | Schreckt die Zielgruppe ab, siehe E15 |
| Rollen im Event, etwa Torwart gesucht | Nur bei wenigen Sportarten sinnvoll |
| Verifizierungs-Zustände für Orte | Siehe E3 |
| Schutz gegen massenhaft angelegte Fake-Orte | Bewusst akzeptierte Lücke, siehe E3 |
| Push-Nachrichten | Erst mit den nativen Apps, siehe E8 |
| Native Apps für iOS und Android | Erst wenn das Web läuft, siehe E9 |
| Rückfluss von Korrekturen nach OpenStreetMap | Nie besprochen, siehe offene Punkte |

### Ideen für später

- Bewertung der Spielstärke durch Mitspieler, um gezielt Spiele auf einem Niveau
  zu organisieren. **Einwand, der zuerst gelöst werden muss:** wer schlechte
  Bewertungen hat, legt einfach einen neuen Account an.
- Objektives Verlässlichkeitssignal ohne Wertung, etwa wie oft jemand zugesagt und
  nicht kurzfristig abgesagt hat.

---

## 10. Offene Punkte

- **Rückfluss nach OpenStreetMap.** Sollen von Nutzern korrigierte oder ergänzte
  Orte zurück in OSM fließen? Noch nicht entschieden. **Stand heute: nein.** Ein
  in sport2gether angelegter Ort existiert nur in unserer Datenbank und wird
  nirgendwo sonst sichtbar. Ein Rückfluss bräuchte ein OSM-Konto, die
  Beachtung der OSM-Regeln für Importe und eine Prüfung jedes Eintrags durch
  einen Menschen. Das ist ein eigenes Vorhaben, siehe Roadmap.
- **Identitätsprüfung mit Ausweis.** Gewünscht, damit sich Menschen sicher
  fühlen. Einschätzung: Eine Ausweisprüfung kostet pro Nutzer Geld bei einem
  Dienstleister, erzeugt hochsensible Daten, die möglichst nicht bei uns liegen
  dürfen, und kostet in der Startphase genau die Anmeldungen, die wir brauchen.
  Sie löst das eigentliche Problem auch nicht allein, denn ein geprüfter
  Erwachsener kann trotzdem eine Gefahr sein. Was wirklich schützt, ist die
  Bauart der App: Termine sind öffentlich, in Gruppen, an öffentlichen Orten,
  es gibt keine Direktnachrichten, und es gibt Melden und Sperren. Vorschlag:
  Stufenmodell. Zur öffentlichen Beta Telefonnummer als Hürde gegen
  Wegwerfkonten, danach eine **freiwillige** Prüfung mit "Verifiziert"-Abzeichen
  über einen EU-Dienstleister, bei dem nur "geprüft: ja, Datum" bei uns
  gespeichert wird. Ersteller können dann festlegen, dass nur Verifizierte
  zusagen dürfen. Entscheidung offen.
- **E-Mail-Versand.** Anbieter für Magic Links und Benachrichtigungen noch offen.
- **Sprache.** Vorschlag: Deutsch für Version 1, Englisch beim Schritt zum
  globalen Ausbau.
- **Rechtstexte.** Nutzungsbedingungen, Datenschutzerklärung und Impressum
  müssen vor dem öffentlichen Start stehen und geprüft sein.
- **Fotos von Orten.** Ob Nutzer Bilder hochladen dürfen, ist nicht entschieden.
  Falls ja, kommen Speicher, Moderation und Urheberrecht dazu.

---

## 11. Umsetzungsstand

Stand 2026-09-04, Version 0.2. Startanleitung in [README.md](README.md),
geplante Versionen und Ideenspeicher in [ROADMAP.md](ROADMAP.md), Änderungen
in [CHANGELOG.md](CHANGELOG.md).

### Gebaut und geprüft

| Entscheidung | Umgesetzt als |
|---|---|
| E2 Ortsdaten aus OSM | Import von 1.099 öffentlichen Sportstätten in Solingen |
| E3 Jeder darf Orte anlegen | Karte mit Punktsetzung, Ausstattung ergänzbar |
| E4 Feste Ausstattung, freie Aktivität | 22 Ausstattungen, Aktivität im Event frei |
| E5 Klicks nach außen zählen | Tabelle `outbound_click`, Weiterleitung über eigenen Code |
| E6 Öffentlich plus Einladungslink | Private Termine nur unter `/e/<slug>`, sonst 404 |
| E7 Lesen frei, Mitmachen mit Konto | Magic Link, alle Leseseiten ohne Anmeldung |
| E11 Kommentarstrang | Pro Termin, mit Löschen und Melden. Seit E21 Gruppenchat nur für die Gruppe, bei Serien einer für die Serie |
| E12 Limit und Warteliste | Automatisches Nachrücken mit Benachrichtigung |
| E14 Konfliktanzeige statt Sperre | Hinweis beim Anlegen, Sichtbarkeit in beide Richtungen |
| E15 Profil | Name, Sportarten, Text. Keine Spielstärke, keine Bewertungen |
| E16 Mindestalter | Hinweis im Fußbereich |
| E17 QR-Ziel | Jeder Ort hat eine feste, ohne Anmeldung nutzbare Adresse |
| L4 Keine Bewegungsprofile | Ortung zentriert nur die Karte, nichts wird gespeichert |
| L5 Lesen ist frei | Server-gerenderte Seiten mit Titel und Beschreibung |
| E4 Ergänzung | Getrennte Listen für Ausstattung und Aktivität, Vorschlagsfeld |
| E5 Bezahlplätze | Kostenpflichtige Anlagen aus OSM mit Betreiber-Link und Klickzählung |
| Abschnitt 5 | Detailangaben aus OSM (Untergrund, Licht, Öffnungszeiten, Geräte) auf der Ortsseite |
| Abschnitt 5 | Einzelobjekte zu Anlagen zusammengefasst, Umriss und Einzelpunkte auf der Karte, Sportartwahl |
| E13 Änderung | Wunschzahl statt Mindestzahl, Termine fallen nicht aus |
| Suche | Suchfeld für Orte, Straßen und Termine; Ortswahl per Suche beim Anlegen |
| E8 Abos | Orten folgen und Umkreis-Abos mit Aktivitäten, Posteingang in der App |
| E6 Ergänzung | Personen folgen, öffentliche Profilseite |
| E3 | Ausstattung korrigieren mit Stückzahl, importfest, Link zum OSM-Objekt |

`npm run selftest` prüft Warteliste, Reihenfolge, Nachrücken, Konflikterkennung
und Absage. 20 Prüfungen, alle bestanden.

### Abweichungen vom Konzept, bewusst

- **Anmeldung selbst gebaut statt über Supabase.** Ein Supabase-Projekt braucht
  ein Konto, das beim Bauen nicht vorlag. Der Eigenbau erfüllt Abschnitt 7 sogar
  besser, weil kein Datensatz an einem fremden Dienst hängt. Anmeldung mit Apple
  und Google fehlt noch und füllt später nur `auth_provider` und
  `auth_provider_id`.
- **PGlite statt Postgres-Server in der Entwicklung.** Gleiches SQL, gleiche
  Datenbank, nur ohne Installation. `DATABASE_URL` schaltet auf einen echten
  Server um.
- **Kein PostGIS.** Für Rechteck-Abfragen über den Kartenausschnitt reicht ein
  gewöhnlicher Index. PostGIS wird erst für die Umkreis-Abos aus E8 gebraucht.
- **Schach in die Ausstattungsliste aufgenommen.** In Solingen stehen 32
  Schachfelder im Freien. E4 erlaubt zentrale Ergänzungen ausdrücklich.
- **Sportanlagen ohne Sportart bekommen keine geratene Ausstattung.** 34 Orte
  zeigen "Ausstattung noch nicht erfasst" und laden zum Ergänzen ein.

### Noch nicht gebaut

| Fehlt | Bemerkung |
|---|---|
| E13 Serientermine | Größtes Einzelstück. Nächster Schritt |
| E8 Abos und Benachrichtigungen | Datenmodell fehlt noch, E-Mail-Versand auch |
| E5 Bezahlplätze pflegen | Zählung und Anzeige stehen, aber keine Oberfläche zum Eintragen |
| E17 QR-Codes auf der Webseite | In der iPhone-App gebaut (Aushang als PDF), auf der Webseite noch nicht |
| Anmeldung mit Apple und Google | Siehe Abweichungen |
| Oberfläche für Meldungen | Meldungen landen in der Tabelle, aber es gibt keine Ansicht |
| Rechtstexte | Impressum, Nutzungsbedingungen, Datenschutzerklärung |

---

## 12. Änderungsprotokoll

| Datum | Was |
|---|---|
| 2026-09-03 | Erstfassung. Entscheidungen E1 bis E17, Leitsätze L1 bis L5, Datenerhebung Solingen. |
| 2026-09-04 | Erster MVP gebaut. Kartenquelle auf OpenFreeMap umgestellt. Umsetzungsstand als Abschnitt 11 ergänzt. |
| 2026-09-04 | Version 0.2: E4 um zwei getrennte Listen ergänzt. Roadmap und Changelog als eigene Dateien. |
| 2026-09-04 | Version 0.3: Abschnitt 5 um Zusammenfassung zu Anlagen erweitert. E13 Wunschzahl statt Absage. E6 Folgen geplant. Abschnitt 10 um OSM-Rückfluss und Identitätsprüfung ergänzt. |
| 2026-09-04 | Version 0.5: E8 Abos und E6 Folgen umgesetzt, Posteingang statt E-Mail. Ausstattung durch Menschen korrigierbar, Import respektiert das. |
| 2026-11-12 | E18: iPhone-App jetzt, gebaut in senkrechten Scheiben. MVP der App in Abschnitt 1.1 eingefroren. |
| 2026-11-12 | E19: Die App beginnt mit der eigenen Gegend und Umkreis statt mit der Karte. 1.1 um Gegenden und Nachrichten erweitert. |
| 2026-11-12 | 1.1 erweitert: Serientermine (E13, erster Teil), Ortssuche beim Anlegen, Kalender, Aktivitäten suchen und vorschlagen. |
| 2026-11-12 | E20: Treffpunkt frei wählen, Termine nur mit Einladungslink in der App. Ideen und Feedback aus der App. |
| 2026-11-13 | E17 ergänzt: Aushang mit QR-Code auch für Termine, Serien mit fester Adresse. |
| 2026-11-13 | E13 ergänzt: Wiederholen wie im Kalender, auch an mehreren Wochentagen, monatlich, mit Ende. |
| 2026-11-13 | E19 geändert: je Gegend alle oder nur bestimmte Sportarten, keine Lieblingssportarten mit größerem Umkreis mehr. |
| 2026-11-13 | E23: Freizeit statt nur Sport, Kategorien, Filter, Orte über die Apple-Kartensuche. E24: Zielgruppe nach Geschlecht und Alter. |
| 2026-11-13 | E22: Vertrauen nach dem Prinzip Kleinanzeigen: Mitglied seit, bestätigte Treffen, positive Abzeichen. Ändert E15. |
| 2026-11-13 | E21: Der Termin ist die Gruppe. Gruppenchat für die Gruppe, bei Serien über alle Wochen. Folgen in der App, gegenseitig heißt Freunde. Weiter keine Direktnachrichten. |
