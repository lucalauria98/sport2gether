# sport2gether — Roadmap und Ideenspeicher

**Stand:** 2026-09-04 · Konzept in [KONZEPT.md](KONZEPT.md) · Was sich wann geändert hat in [CHANGELOG.md](CHANGELOG.md)

## Wie dieses Dokument funktioniert

Drei Regeln aus der Softwareentwicklung, an die wir uns halten:

1. **Versionen nach Semantic Versioning.** `0.x` sind Ausbaustufen vor der
   öffentlichen Beta, jede kann Dinge ändern. `1.0` ist die öffentliche Beta in
   Solingen-Ohligs. `2.0` ist das Buchungsportal, weil es die Rolle der App
   ändert.
2. **Jede Version hat ein Ziel und eine Fertig-Definition.** Fertig heißt:
   gebaut, geprüft, dokumentiert. Nicht: angefangen.
3. **Funktionen sind nach MoSCoW gewichtet.** *Muss* blockiert die Version.
   *Soll* kommt rein, wenn die Zeit reicht. *Kann* ist Bonus. Was nicht in eine
   Version passt, wandert in den Ideenspeicher und wird nicht vergessen.

Neue Ideen kommen **immer zuerst in den Ideenspeicher**, nie direkt in eine
Version. Erst wenn Nutzen und Aufwand grob klar sind, wird zugeordnet.

---

## Versionen

### 0.1 — Kernablauf `fertig · 2026-09-03`

**Ziel:** Karte → Ort → Termin → Zusage funktioniert durchgängig.

| Gewicht | Funktion | Stand |
|---|---|---|
| Muss | Karte mit Sportstätten aus OpenStreetMap, Filter nach Ausstattung | ✅ |
| Muss | Ortsseite mit fester Adresse, ohne Anmeldung lesbar | ✅ |
| Muss | Anmeldung per Magic Link, kein Passwort | ✅ |
| Muss | Termin anlegen mit Aktivität, Zeit, Höchst- und Mindestzahl | ✅ |
| Muss | Zusagen, Warteliste, automatisches Nachrücken mit Benachrichtigung | ✅ |
| Muss | Kommentarstrang pro Termin | ✅ |
| Muss | Konfliktanzeige statt Zeitfenstersperre | ✅ |
| Muss | Öffentliche und Link-Termine | ✅ |
| Muss | Termin absagen, alle informieren | ✅ |
| Muss | Melden von Orten, Terminen, Kommentaren | ✅ |
| Soll | Ort eintragen per Karte | ✅ |
| Soll | Profil mit Name und Sportarten | ✅ |
| Soll | Klicks zu Betreibern zählen | ✅ |

### 0.2 — Datenqualität und Aktivitäten `fertig · 2026-09-04`

**Ziel:** Die Karte lädt zuverlässig, Orte zeigen, was sie können, und die
Sportartenliste passt zu dem, was Menschen tun.

| Gewicht | Funktion | Stand |
|---|---|---|
| Muss | Karte lädt unter Turbopack (MapLibre-Worker) | ✅ |
| Muss | Detailangaben aus OSM: Untergrund, Licht, Öffnungszeiten, Barrierefreiheit, Geräte, Hinweise | ✅ |
| Muss | Getrennte Listen für Ausstattung (was steht da) und Aktivität (was tut man) | ✅ |
| Muss | Treffpunkt und Laufstrecke als Ausstattung für Sport ohne Bauwerk | ✅ |
| Soll | Profil: alle auswählen, keine, Sportart vorschlagen | ✅ |
| Soll | Kostenpflichtige Anlagen aus OSM: Golf, Minigolf, Bowling, Schwimmbad, Eisbahn, Fitnessstudio | ✅ |
| Soll | Filterleiste mit "mehr" statt 33 Chips auf einmal | ✅ |
| Muss | Mehrfachanzeige: Einzelobjekte zu Anlagen zusammengefasst, Stückzahlen je Ausstattung | ✅ 0.2.1 |
| Kann | Favicon, Schrift für Zähler auf der Karte | ✅ |

### 0.3 — Suche und Anlagen auf der Karte `fertig · 2026-09-04`

**Ziel:** Man findet Orte und Termine über ein Suchfeld, und eine Anlage sieht
auf der Karte wie eine Anlage aus.

| Gewicht | Funktion | Stand |
|---|---|---|
| Muss | Suchfeld für Orte, Straßen und Termine; Karte springt zum Treffer | ✅ |
| Muss | Termin anlegen über Ortssuche statt nur über die Karte | ✅ |
| Muss | Gelände als Eltern erweitert: Freibad, Schwimmbad, Stadion, Schulgelände, Hochschule | ✅ |
| Muss | Umriss der Anlage und Einzelobjekte ab Zoom 15 | ✅ |
| Muss | Sportart wählen: Tipp auf die Anlage zeigt Sportarten, Tipp auf den Platz wählt sie vor | ✅ |
| Muss | Termine fallen nicht aus: Wunschzahl statt Mindestzahl | ✅ |
| Soll | Hinweis beim Ort-Anlegen, dass nichts nach OpenStreetMap geht | ✅ |

### 0.5 — Reichweite, lokal prüfbar `fertig · 2026-09-04`

Vorgezogen vor 0.4, weil alles darin ohne Drittanbieter geht. Der
E-Mail-Versand selbst bleibt offen, jede Nachricht liegt aber im Posteingang
der App und im Postausgang.

| Gewicht | Funktion | Stand |
|---|---|---|
| Muss | Orten folgen | ✅ |
| Muss | Umkreis-Abos mit Radius und Aktivitäten, einzeln abschaltbar | ✅ ohne PostGIS |
| Muss | Personen folgen, Benachrichtigung bei Anlegen und Zusagen | ✅ |
| Muss | Posteingang in der App mit Zähler | ✅ |
| Muss | Öffentliche Profilseite | ✅ |
| Muss | Ausstattung korrigieren, importfest, mit OSM-Link | ✅ |
| Soll | Eingeben statt Ankreuzen | ✅ |
| Soll | Sportsymbole auf der Karte wie in der Legende | ✅ |
| Soll | Kartenfilter vorbelegt nach den Sportarten im Profil | ✅ 0.5.2 |
| Soll | Mehrere Städte importieren, Karte kennt die geladenen Gebiete | ✅ 0.5.2 |
| Muss | Filter nach Zugänglichkeit: öffentlich, Schulhof, Vereinsgelände, kostenpflichtig | ✅ 0.5.3 |
| Muss | Nachbarstädte blenden sich nicht mehr gegenseitig aus | ✅ 0.5.3 |
| Offen | E-Mail-Versand über EU-Anbieter | → 1.0 |
| Offen | Web-Push, installierbare Web-App | → 1.0 |

### 0.6 — Verlässlichkeit `geplant, vorher 0.4`

**Ziel:** Termine, die jede Woche stattfinden, und ein Betreiber-Werkzeug für
das, was Nutzer melden.

| Gewicht | Funktion | Bezug |
|---|---|---|
| Muss | Serientermine: automatisch erzeugt, zwei im Voraus, Erinnerung, Selbstpause | KONZEPT E13 |
| Muss | Änderung an der Serie macht Zusagen ungültig, alle sagen neu zu | KONZEPT E13 |
| Muss | Ansicht für Meldungen und Vorschläge (nur Admin) | KONZEPT E11 |
| Soll | Ort umbenennen und Ausstattung korrigieren, Import überschreibt nicht | `name_edited` |
| Soll | QR-Code pro Ort erzeugen und drucken | KONZEPT E17 ✅ |
| Soll | Termin in den Kalender (.ics) | Ideenspeicher |
| Kann | Trinkwasser und Toiletten in der Nähe anzeigen | Ideenspeicher |
| Kann | Doppelte Stationen einer Anlage zusammenfassen | Ideenspeicher |

**Fertig, wenn:** Ein Dienstagstermin läuft drei Wochen ohne Zutun. Der Selbsttest deckt Serien ab.

### 0.7 — Teilen und Auffindbarkeit `geplant`

| Gewicht | Funktion | Bezug |
|---|---|---|
| Soll | Teilen-Knopf (Web Share API) auf Termin und Ort | Ideenspeicher |
| Soll | Termin in Kalender (.ics) | Ideenspeicher |
| Kann | Sitemap und Open-Graph-Bilder für Suchmaschinen | Ideenspeicher |
| Kann | PostGIS, sobald Abos in die Tausende gehen | KONZEPT Abschnitt 4 |

### 1.0 — Öffentliche Beta Solingen-Ohligs `geplant`

**Ziel:** Fremde Menschen dürfen die App benutzen, ohne dass etwas Rechtliches oder Technisches fehlt.

| Gewicht | Funktion | Bezug |
|---|---|---|
| Muss | Impressum, Nutzungsbedingungen (ab 16), Datenschutzerklärung, anwaltlich geprüft | KONZEPT E16 |
| Muss | Konto löschen und Daten exportieren (DSGVO) | Pflicht ✅ |
| Muss | Hosting in der EU, Datenbank in Frankfurt, Auftragsverarbeitung | KONZEPT E10 |
| Muss | Sicherungen mit geprüfter Wiederherstellung | KONZEPT L3 |
| Muss | Anmeldung mit Apple und Google | KONZEPT E7 |
| Muss | E-Mail-Versand über einen EU-Anbieter, Posteingang bleibt | KONZEPT Abschnitt 10 |
| Soll | Web-Push auf Android, installierbare Web-App | KONZEPT E9 |
| Muss | Schutz gegen Massenanmeldungen und Spam (Rate-Limits) | KONZEPT E3, bewusst offen |
| Soll | Telefonnummer bestätigen als Hürde gegen Wegwerfkonten | KONZEPT Abschnitt 10 |
| Muss | Fehlerüberwachung und Erreichbarkeitsprüfung | Betrieb |
| Soll | Nutzer blockieren | Sicherheit |
| Soll | Aufkleber mit QR-Codes an den ersten zehn Plätzen | KONZEPT E17 |
| Kann | Englisch | KONZEPT Abschnitt 10 |

**Fertig, wenn:** Der Migrationsprüfpunkt aus KONZEPT.md Abschnitt 7 wurde einmal tatsächlich durchgespielt: Umzug auf einen anderen Postgres in einer Nacht, ohne Datenverlust.

### 1.x — Nach der Beta `Ideen`

Fotos von Orten · ~~Verlässlichkeitssignal ohne Wertung~~ ✅ (E22) · Laufstrecken und MTB-Routen aus OSM-Relationen · Bezahlplätze pflegen (Oberfläche für Betreiber) · Platzzustand melden ("Netz kaputt") · Dunkelmodus · Wetterhinweis am Termin · **Freiwillige Identitätsprüfung** mit "Verifiziert"-Abzeichen über einen EU-Dienstleister, Ersteller können sie für ihren Termin verlangen · ~~**Freunde** als gegenseitiges Folgen~~ ✅ in der App (E21)

### 2.0 — Buchungsportal `Vision`

**Ziel:** Kostenpflichtige Plätze direkt buchen, Gebühr vom Betreiber (KONZEPT.md Abschnitt 8).

Zahlungsdienstleister im Marktplatzmodell · Identitätsprüfung je Betreiber · exklusive Zeitfenster **nur** für Bezahlplätze (Leitsatz L1 gilt dort nicht) · Storno und Erstattung · Haftung · Neubewertung Datenschutz · native Apps für iOS und Android (KONZEPT E9)

**Voraussetzung:** Die Klickzahlen aus E5 belegen Nachfrage. Ohne diese Zahl wird 2.0 nicht begonnen.

---

## Ideenspeicher

Alles, was noch keiner Version zugeordnet ist. Aufwand grob: **S** Stunden, **M** Tage, **L** Wochen.

| Idee | Nutzen | Aufwand | Status |
|---|---|---|---|
| Trinkwasser, Toiletten, Parkplatz in der Nähe eines Ortes | Praktisch vor Ort, kommt aus OSM (`amenity=drinking_water`) | S | Idee → 0.4 Kann |
| Laufstrecken und MTB-Trails als Linien aus OSM-Routen | Läufer und Biker bekommen echte Strecken statt Punkte | L | Idee → 1.x |
| Termin in Kalender exportieren (.ics) | Nichts vergessen, kein Zutun | S | Idee → 0.4 Soll |
| Teilen-Knopf mit Web Share API | Ein Tipp statt Link kopieren, wichtig auf dem Handy | S | Idee → 0.5 Soll |
| Anfahrt in Apple Maps und Google Maps | Heute nur OSM-Link | S | Idee |
| Doppelte Stationen zusammenfassen (13 Geräte einer Trasse) | Aufgeräumtere Karte | M | ✅ erledigt in 0.2.1 |
| Verschiedene Sportarten auf einem Gelände ohne OSM-Fläche zusammenfassen | Ein Ort statt drei | M | Teilweise erledigt in 0.3: Schulgelände, Bäder und Stadien sind jetzt Flächen. Rest: Gelände, das in OSM gar nicht gezeichnet ist |
| Identitätsprüfung mit Ausweis, wie bei Tinder | Sicherheitsgefühl, Schutz vor Missbrauch | L | Einschätzung in KONZEPT Abschnitt 10. Vorschlag: freiwillig, Abzeichen, EU-Dienstleister → 1.x |
| Folgen und Benachrichtigung, wenn eine bestimmte Person zusagt | Man geht hin, wenn Eric hingeht | M | ✅ erledigt in 0.5 |
| Ausstattung eines Ortes korrigieren, importfest | Falscher Basketballplatz verschwindet und bleibt weg | S | ✅ erledigt in 0.5 |
| Freundschaften mit Anfrage und Bestätigung | Vertrauter Kreis | M | ✅ als gegenseitiges Folgen ohne Anfrage (E21) |
| Echte OSM-Doppelungen nach OSM zurückmelden | Gibt der Gemeinschaft etwas zurück, in Solingen genau ein Fall | S | Idee |
| Ort umbenennen durch Nutzer | Selbst gebaute Namen sind manchmal daneben | S | Idee → 0.4 Soll |
| Platzzustand melden ("Netz kaputt", "gesperrt") | Verlässlichkeit, war in E3 vertagt | M | Idee → 1.x |
| Check-in "war da" nach dem Termin | Beleg, dass der Platz existiert und genutzt wird (E3 vertagt) | M | Idee |
| Verlässlichkeitssignal ohne Wertung (zugesagt vs. kurzfristig abgesagt) | Weniger Leerlauf am Platz, ohne Bewertungslawine | M | ✅ als „Zuverlässig: 8 von 9 wahrgenommen“ (E22) |
| Spielstärke durch Mitspieler bewerten | Spiele auf einem Niveau organisieren | L | Idee, **Einwand offen:** neuer Account löscht alles |
| Fotos von Orten hochladen | Man sieht, was einen erwartet | M | Idee → 1.x, braucht Moderation und Urheberrecht |
| Wetterhinweis am Termin | "Es regnet, fällt das aus?" beantwortet sich selbst | S | Idee → 1.x |
| Dunkelmodus | Abends am Platz angenehmer | S | Idee → 1.x |
| Englisch | Voraussetzung für den globalen Ausbau (E1) | M | Idee → 1.0 Kann |
| Sitemap, Open-Graph-Bilder | Bessere Auffindbarkeit (L5) | S | Idee → 0.5 Kann |
| Installierbare Web-App mit Manifest | Symbol auf dem Homebildschirm, Push auf Android | S | Idee → 0.5 Soll |
| Rate-Limits gegen Spam-Orte und Massenanmeldungen | Die bewusst offene Lücke aus E3 schließen | M | Idee → 1.0 Muss |
| Nutzer blockieren | Sicherheit, sobald Fremde aufeinandertreffen | M | Idee → 1.0 Soll |
| Admin-Bereich für Meldungen und Vorschläge | Heute nur Tabellen | M | Idee → 0.4 Muss |
| Konto löschen, Daten exportieren | DSGVO-Pflicht vor jedem öffentlichen Start | M | Idee → 1.0 Muss |
| Rückfluss von Korrekturen nach OpenStreetMap | Gibt der Gemeinschaft etwas zurück | L | Idee, nie entschieden (KONZEPT Abschnitt 10) |
| Kommunale Open Data als zweite Quelle | Amtliche Listen mit Zustand und Betreiber, offen lizenziert. Konkret: offenedaten-koeln.de "Spiel- und Sportplätze Köln", open.nrw Sportstätten je Stadt | M je Stadt, eigenes Format pro Portal | Idee. Lohnt erst, wenn dort Nutzer sind |
| Community-Karten für Calisthenics (Caliplaces, HowToCalisthenics, Calisthenics-Parks-App) | Beste Abdeckung für Outdoor-Gyms mit Fotos | – | Verworfen als Datenquelle: proprietär, keine offene Lizenz, kein API. Als Vorbild fürs Melden und Fotos brauchbar |
| Freundes-System | Bewusst weggelassen (E6), erst bei Nutzerdichte | L | Verworfen für 1.0 |
| Echtzeit-Chat, Direktnachrichten | Bewusst weggelassen (E11). Gruppenchat am Termin ✅ (E21), Direktnachrichten weiter nicht | L | Verworfen für 1.0 |
| Zeitfenstersperre auf freien Plätzen | Widerspricht Leitsatz L1 | – | Verworfen |
| Rollen im Termin ("Torwart gesucht") | Nur bei wenigen Sportarten sinnvoll | M | Verworfen für 1.0 |

| Nutzer bestätigen die Einstufung ("komme ich hier rein?") | Die Namensheuristik liegt bei Vereinen manchmal daneben | S | Idee → 0.6 |

### Beobachtungen aus den Daten, noch ohne Entscheidung

- OSM kennt bei 123 von 1.099 Orten den Untergrund, bei 44 die Beleuchtung. Der Rest ist leer. Nutzer könnten das ergänzen, siehe "Platzzustand melden".
- Reitplätze sind seit 0.5.1 eine eigene Ausstattung, damit sie nicht mehr als Fußball erscheinen. Ob sie auf der Karte überhaupt sinnvoll sind, ist offen: fast immer Vereinsgelände. Sie stehen hinter "mehr" in der Filterleiste.
- Der Importbericht nennt jetzt unbekannte Sportarten. Sobald eine davon häufig wird (etwa Padel), gehört sie in die Liste.
- 50 Fitnessstationen tragen den Gerätetyp (`fitness_station=horizontal_bar`). Das wird jetzt angezeigt, könnte aber auch filterbar sein ("Ort mit Klimmzugstange").
