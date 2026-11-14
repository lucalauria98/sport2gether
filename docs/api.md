# API für die iPhone-App (`/api/v1`)

Der Vertrag zwischen Server und App. Jeder Endpunkt unter `/api/v1` steht hier.

## Gemeinsame Regeln

- Antworten sind JSON (`Content-Type: application/json`).
- Zeitangaben sind ISO 8601 in UTC ohne Millisekunden, etwa `2026-09-12T16:30:00Z`.
- Fehler haben immer die Form `{ "error": "Text für Menschen" }` mit passendem
  Statuscode. Die App zeigt den Text an.
- Fehler, die zu einem Eingabefeld gehören, nennen es: `{ "error": "...", "field": "starts_at" }`.
- Ids sind UUIDs. Eine Id, die es nicht gibt oder die ungültig ist, ergibt 404.
- Anfragen mit Rumpf schicken JSON. Schlüssel sind `snake_case`.
- **Anmeldung:** Wer angemeldet ist, schickt `Authorization: Bearer <token>`. Den
  Token gibt es über `POST /api/v1/auth/token`, er gilt 90 Tage. Endpunkte mit
  „angemeldet“ antworten ohne gültigen Token mit 401
  `{ "error": "Bitte melde dich an." }`. Die App meldet sich dann ab.
- Ohne Vermerk brauchen Endpunkte keine Anmeldung.

## `GET /api/v1/places?bbox=west,south,east,north`

Orte im Kartenausschnitt (nur öffentlich zugängliche, wie die Webkarte). Höchstens
2000 Orte; sind es mehr, ist `truncated` wahr.

Der Ausschnitt darf höchstens 1 Grad breit und hoch sein. Größere Ausschnitte
ergeben 400 mit `"Ausschnitt zu groß. Bitte näher heranzoomen."`. Fehlende oder
ungültige `bbox` ergibt 400.

```json
{
  "places": [
    {
      "id": "0b1c1c0e-6f0e-4f55-9a53-2f5b1b6d9d11",
      "name": "Bolzplatz Teststraße",
      "lat": 51.166,
      "lon": 7.0075,
      "features": ["fussball"],
      "upcoming": 2
    }
  ],
  "truncated": false
}
```

`features` sind Schlüssel der Ausstattung. `upcoming` ist die Zahl kommender,
öffentlicher, nicht abgesagter Termine.

Mit `&events=1` kommen nur Orte mit kommenden Terminen, dann aber jeder Zugang
(auch Vereinsgelände und Schulhöfe), damit die Karte dieselben Termine zeigt wie
`POST /api/v1/events/nearby`.

## `GET /api/v1/places/:id`

Ein Ort mit seinen kommenden Terminen. Termine mit Sichtbarkeit „nur mit Link“
fehlen. Abgesagte Termine stehen drin, mit `status: "cancelled"`. Unbekannter oder
ausgeblendeter Ort: 404. `meetpoint` ist wahr bei einem frei gewählten
Treffpunkt (E20); dafür bietet die App keinen Aushang an.

```json
{
  "id": "0b1c1c0e-6f0e-4f55-9a53-2f5b1b6d9d11",
  "name": "Bolzplatz Teststraße",
  "lat": 51.166,
  "lon": 7.0075,
  "street": "Teststraße",
  "description": null,
  "features": [{ "key": "fussball", "label": "Fußball" }],
  "access": { "key": "public", "label": "Öffentlich" },
  "is_paid": false,
  "meetpoint": false,
  "events": [
    {
      "id": "7d2f6c3a-1c1e-4a7e-8d0b-3a6f6f0c2b44",
      "title": "Fußball",
      "activity": "Fußball",
      "activity_label": "Fußball",
      "starts_at": "2026-09-12T16:30:00Z",
      "going": 3,
      "max_participants": 10,
      "status": "active"
    }
  ]
}
```

`street`, `description` und `max_participants` können `null` sein. `status` ist
`active` oder `cancelled`.

## `GET /api/v1/events`

Die nächsten 50 öffentlichen Termine, aufsteigend nach Beginn. Termine „nur mit
Link“, abgesagte Termine und Termine an ausgeblendeten Orten stehen nicht drin.
Laufende Termine bleiben bis drei Stunden nach Beginn in der Liste.

```json
{
  "events": [
    {
      "id": "7d2f6c3a-1c1e-4a7e-8d0b-3a6f6f0c2b44",
      "title": "Fußball",
      "activity": "Fußball",
      "activity_label": "Fußball",
      "starts_at": "2026-09-12T16:30:00Z",
      "going": 3,
      "max_participants": 10,
      "status": "active",
      "place": { "id": "1b0c…", "name": "Bolzplatz Ohligs" }
    }
  ]
}
```

## `GET /api/v1/places/search?q=…&lat=…&lon=…`

Orte nach Name oder Straße, für „Termin anlegen“. Ab zwei Zeichen, höchstens 20
Treffer. Mit `lat` und `lon` stehen nahe Orte vorne und `distance_m` ist gefüllt,
sonst `null`. Jeder Zugang, `access` sagt welcher.

```json
{
  "places": [
    { "id": "…", "name": "Bolzplatz Friedenstraße", "street": "Friedenstraße",
      "lat": 51.17, "lon": 7.02, "summary": "Fußball",
      "access": { "key": "public", "label": "Öffentlich" }, "distance_m": 1500 }
  ]
}
```

## `POST /api/v1/events/nearby`

„In deiner Nähe“: laufende und kommende öffentliche Termine in den Gegenden
der App, aufsteigend nach Beginn, höchstens 100. Vorbei heißt: Beginn plus
Dauer liegt in der Vergangenheit. POST, weil die Gegenden im Rumpf stehen;
gespeichert wird dabei nichts. Abgesagte Termine und „nur mit Link“ fehlen.

```json
{
  "areas": [
    { "label": "Zuhause", "lat": 51.17, "lon": 7.01, "radius_km": 5, "sports": [], "categories": [] }
  ]
}
```

Ein Termin gehört dazu, wenn sein Ort im Umkreis `radius_km` einer Gegend
liegt und seine Aktivität in `sports` oder seine Kategorie in `categories`
steht. Sind beide leer, gehört alles dazu. Die Regeln der Gegenden stehen bei
`PUT /api/v1/me/areas`. Antwort wie `GET /api/v1/events`, dazu je Termin
`distance_m` (Entfernung zur nächsten passenden Gegend in Metern), `my_status`
(angemeldet: `in`, `waiting` oder `null`) und `is_mine`.

## `GET /api/v1/events/:id`

Ein Termin. Auch Termine mit Sichtbarkeit „nur mit Link“ sind über ihre Id
erreichbar. Unbekannter Termin oder ausgeblendeter Ort: 404. Angemeldet kommen
der eigene Stand und die Teilnehmenden dazu.

```json
{
  "id": "7d2f6c3a-1c1e-4a7e-8d0b-3a6f6f0c2b44",
  "title": "Fußball",
  "custom_title": null,
  "activity": "Fußball",
  "activity_label": "Fußball",
  "starts_at": "2026-09-12T16:30:00Z",
  "duration_min": 90,
  "description": "Bitte eigenen Ball mitbringen.",
  "place": {
    "id": "0b1c1c0e-6f0e-4f55-9a53-2f5b1b6d9d11",
    "name": "Bolzplatz Teststraße",
    "lat": 51.166,
    "lon": 7.0075
  },
  "creator": { "id": "5e0d…", "name": "Mira" },
  "going": 3,
  "max_participants": 10,
  "min_participants": 4,
  "waiting": 0,
  "status": "active",
  "cancel_reason": null,
  "ended": false,
  "signed_in": true,
  "my_status": "in",
  "can_edit": false,
  "participants": [
    { "id": "5e0d…", "name": "Mira", "status": "in", "message": null },
    { "id": "9a1f…", "name": "Luca", "status": "in", "message": "Komme 10 Minuten später" }
  ]
}
```

- `title` ist die Überschrift oder, wenn keine gesetzt ist, die Aktivität.
  `custom_title` ist nur die Überschrift (für das Bearbeiten), sonst `null`.
- `going` ist die Zahl der Zusagen, `waiting` die Länge der Warteliste.
- `description`, `max_participants`, `min_participants` und `cancel_reason`
  können `null` sein. `cancel_reason` ist nur bei `status: "cancelled"` gefüllt.
- `ended` ist wahr, sobald Beginn plus Dauer vorbei sind. Dann gibt es kein
  Zusagen mehr.
- `creator.name` ist „Gelöschtes Konto“, wenn das Konto nicht mehr besteht.
- `signed_in` sagt, ob der Token gültig war. Ohne Anmeldung sind `my_status`
  `null`, `can_edit` `false` und `participants` leer.
- `my_status` ist `in` (dabei), `waiting` (Warteliste) oder `null`.
- `can_edit` ist wahr für die Person, die den Termin angelegt hat.
- `participants` stehen in der Reihenfolge: erst Zusagen, dann Warteliste, je
  nach Zeitpunkt.
- `place.meetpoint` ist wahr bei einem frei gewählten Treffpunkt (E20), der
  hat keine Ortsseite mit Ausstattung.
- `visibility` ist `public` oder `link`. `share_path` ist der Pfad auf der
  Webseite zum Einladen: `/events/<id>`, bei „nur mit Link“ `/e/<geheim>`.
- `series` ist `null` oder die Serie, zu der der Termin gehört (E13):
  `{ "id": "…", "interval_weeks": 1, "status": "active", "label": "Jeden Montag und Dienstag um 18:00", "days_label": "Jeden Montag und Dienstag", "weekdays": [1, 2], "freq": "weekly", "every": 1, "month_rule": null, "until": null, "share_path": "/serie/…" }`.
  `label` und `days_label` sind fertige Sätze wie „Jeden ersten Samstag im
  Monat um 10:00, bis 31. März 2027“.
  `status` ist `active`, `paused` (Selbstpause nach zwei Terminen ohne
  Zusagen) oder `ended`. `share_path` ist die feste Adresse der Serie auf der
  Webseite, für Aushänge mit QR-Code (E17): Sie leitet immer zum laufenden
  oder nächsten Termin weiter, bei „nur mit Link“ zu dessen geheimer Adresse.
  Gibt es keinen mehr, zum letzten Termin.
- `creator.id` ist `null`, wenn das Konto gelöscht wurde. Sonst führt sie zur
  Person (`GET /api/v1/users/:id`).
- `chat` ist der Gruppenchat auf einen Blick (E21):
  `{ "member": true, "series": false, "count": 4, "unread": 1 }`. `member` sagt,
  ob man zur Gruppe gehört (zugesagt, Warteliste oder angelegt), `unread` zählt
  neue Nachrichten anderer seit dem letzten Lesen.
- `category` und `category_label` (E23): Kategorie des Termins, etwa `essen`
  und „Kaffee und Essen“. Auch in allen Listen von Terminen.
- `audience` (E24): `null` oder `{ "genders": ["female"], "min_age": 25,
  "max_age": 40, "label": "Nur für Frauen, 25 bis 40 Jahre" }`. In Listen nur
  der Satz als `audience`.
- `audience_problem` (angemeldet): `null` oder warum man nicht zusagen kann,
  etwa „Nur für Frauen, 25 bis 40 Jahre.“ oder was im Profil fehlt.
- `after` (angemeldet, E22): `{ "can_confirm": true, "confirmed": false }`.
  `can_confirm` ist wahr für die Person, die den Termin angelegt hat, nach dem
  Ende, bis 30 Tage danach, nicht bei abgesagten.
- Je Eintrag in `participants` (angemeldet, E22): `attended` (nur für die
  Person mit `can_confirm`, sonst `null`), `can_kudos` (darf ich dieser Person
  ein Abzeichen geben) und `my_kudos` (welche ich ihr gegeben habe).

## `GET /api/v1/activities?place_id=…`

Aktivitäten für das Formular. `suggested` sind die, die zur Ausstattung des
Ortes passen (leer ohne `place_id`), `all` ist die ganze feste Liste. Die
Aktivität eines Termins bleibt trotzdem frei wählbar.

```json
{
  "suggested": [{ "key": "fussball", "label": "Fußball", "category": "sport" }],
  "all": [{ "key": "fussball", "label": "Fußball", "category": "sport" },
          { "key": "kaffee", "label": "Kaffee", "category": "essen" }],
  "categories": [{ "key": "sport", "label": "Sport", "emoji": "⚽" },
                 { "key": "essen", "label": "Kaffee und Essen", "emoji": "☕" }]
}
```

`categories` (E23) in der Reihenfolge, in der die App sie zeigt. Jede
Aktivität gehört zu genau einer Kategorie.

## Anmeldung

### `POST /api/v1/auth/code`

Eingabe `{ "email": "anna@example.de" }`. Schickt eine Mail mit einem
sechsstelligen Code (10 Minuten gültig) und dem Anmeldelink der Webseite.

- 200 `{ "ok": true }`, gleich für alle Adressen. Es verrät nicht, ob es ein
  Konto gibt.
- Nur in der Entwicklung ohne Versanddienst steht der Code zusätzlich in der
  Antwort: `{ "ok": true, "dev_code": "123456" }`.
- 400 mit `field: "email"` bei ungültiger Adresse.
- 429 nach drei Codes in 30 Minuten je Adresse oder zehn je IP in einer Stunde.
- 503, wenn in Produktion kein Versanddienst eingerichtet ist.

### `POST /api/v1/auth/token`

Eingabe `{ "email": "anna@example.de", "code": "123456" }`. Leerzeichen im Code
sind egal. Es gilt nur der zuletzt angeforderte Code, und nur einmal. Nach fünf
falschen Versuchen ist er verbraucht.

```json
{
  "token": "Zq3…",
  "user": { "id": "5e0d…", "email": "anna@example.de", "display_name": "anna" },
  "needs_name": true
}
```

`needs_name` ist wahr, wenn das Konto gerade neu angelegt wurde. Sein
vorläufiger Name ist der Teil der Adresse vor dem @, deshalb fragt die App nach
einem Namen. Fehler: 400 mit `field: "code"` und Text wie „Der Code stimmt
nicht.“, „Der Code gilt nicht mehr. Fordere bitte einen neuen an.“ oder „Zu viele
Fehlversuche. Fordere bitte einen neuen Code an.“

### `POST /api/v1/auth/logout`

Angemeldet. Der Token gilt danach nicht mehr. Antwort `{ "ok": true }`, auch
wenn er schon ungültig war.

## Eigenes Konto

### `GET /api/v1/me`

Angemeldet. `{ "id": "5e0d…", "email": "anna@example.de", "display_name": "Anna", "gender": null, "birth_year": null }`

`gender` (`female`, `male`, `diverse`) und `birth_year` sind freiwillig und nur
für Termine mit Zielgruppe da (E24). Andere sehen sie nicht.

### `PATCH /api/v1/me`

Angemeldet. Nur was im Rumpf steht, wird geändert, `null` leert:
`{ "display_name": "Anna", "gender": "female", "birth_year": 1994 }`. Name 2 bis
60 Zeichen. Geburtsjahr ab 1920, höchstens 16 Jahre zurück („Die App ist ab 16
Jahren.“). Antwort wie `GET /api/v1/me`. Fehler 400 mit dem Feld als `field`.

### `DELETE /api/v1/me`

Angemeldet. Löscht das Konto mit derselben Logik wie die Webseite: eigene
künftige Termine werden abgesagt und alle Zugesagten benachrichtigt, eigene
Zusagen werden zurückgezogen (Wartende rücken nach), Sitzungen, Anmeldecodes,
Posteingang und Postausgang verschwinden. Vergangene Termine bleiben mit
„Gelöschtes Konto“ stehen. Antwort `{ "ok": true }`. Schlägt es fehl: 500, das
Konto besteht weiter.

### `GET /api/v1/me/areas`

Angemeldet. Die Gegenden, für die man bei neuen Terminen eine Nachricht bekommt
(Posteingang und Mail). Form wie unten, sonst `{ "areas": [] }`.

### `PUT /api/v1/me/areas`

Angemeldet. Ersetzt die Gegenden aus der App. Eine leere Liste heißt: keine
Nachrichten mehr für Gegenden. Umkreis-Abos der Webseite und gefolgte Orte
bleiben unberührt.

```json
{
  "areas": [
    { "label": "Zuhause", "lat": 51.17, "lon": 7.01, "radius_km": 5, "sports": [] },
    { "label": "Arbeit", "lat": 51.2, "lon": 7.05, "radius_km": 2,
      "sports": ["fussball", "tennis"] }
  ]
}
```

- Höchstens 5 Gegenden. `radius_km` 1 bis 50.
- `lat` und `lon` werden auf zwei Nachkommastellen gerundet (etwa 1 km).
- `sports` (Aktivitäten) und `categories` (E23) aus `GET /api/v1/activities`,
  unbekannte fallen weg. Beide leer heißt alles, auch unbekannte Aktivitäten
  wie Bierpong. Sonst gehört ein Termin dazu, wenn seine Aktivität oder seine
  Kategorie ausgewählt ist.
  Bis 2026-11-13 gab es stattdessen `favorites` mit `favorites_radius_km`.
- `label` bis 40 Zeichen, leer wird „Gegend“.
- Antwort: die gespeicherten Gegenden, gerundet. Ungültig: 400 mit
  `field: "areas"`.

### `GET /api/v1/me/events`

Angemeldet. Eigene Termine: selbst angelegt, zugesagt oder auf der Warteliste.
Kommende und laufende (bis drei Stunden nach Beginn), auch abgesagte, damit man
die Absage sieht. Aufsteigend nach Beginn, höchstens 100.

```json
{
  "events": [
    {
      "id": "7d2f…",
      "title": "Fußball",
      "activity": "Fußball",
      "activity_label": "Fußball",
      "starts_at": "2026-09-12T16:30:00Z",
      "going": 3,
      "max_participants": 10,
      "status": "active",
      "place": { "id": "1b0c…", "name": "Bolzplatz Ohligs" },
      "my_status": "waiting",
      "is_mine": false,
      "chat_unread": 2
    }
  ]
}
```

`chat_unread` zählt neue Nachrichten im Gruppenchat. Bei einer Serie steht die
Zahl nur beim ersten ihrer Termine in der Liste, damit sie nicht doppelt zählt.

## Termine anlegen, ändern, zusagen

Alle Antworten mit Termin haben die Form von `GET /api/v1/events/:id`.

### `POST /api/v1/events`

Angemeldet. Dieselben Regeln wie das Formular der Webseite.

```json
{
  "place_id": "0b1c1c0e-6f0e-4f55-9a53-2f5b1b6d9d11",
  "activity": "Fußball",
  "title": "5 gegen 5",
  "description": null,
  "starts_at": "2026-09-12T16:30:00Z",
  "duration_min": 90,
  "max_participants": 10,
  "min_participants": null,
  "force": false
}
```

- Pflicht: `place_id`, `activity` (2 bis 60 Zeichen, frei wählbar),
  `starts_at` (nicht in der Vergangenheit). `duration_min` 15 bis 600, ohne
  Angabe 90. `max_participants` und `min_participants` 2 bis 200 oder `null`,
  die Wunschzahl nicht über der Höchstzahl.
- Statt `place_id` geht ein frei gewählter Treffpunkt (E20):
  `"meetpoint": { "label": "Wiese am Weiher", "lat": 51.1712, "lon": 7.0123 }`.
  Name 2 bis 80 Zeichen, der Punkt wird nicht gerundet. Daraus entsteht ein Ort,
  der nur über seine Termine erscheint, nicht auf der Karte aller Orte und
  nicht in der Suche. Scheitert der Termin, verschwindet er wieder. Fehler am
  Treffpunkt: 400 mit `field: "meetpoint"`.
- `visibility`: `"public"` (Standard) oder `"link"`. Termine nur mit Link stehen
  auf keiner Karte und in keiner Liste, wer den Link (`share_path`) hat, sieht
  und sagt zu (E6).
- `recurrence` (freiwillig) macht den Termin zum ersten einer Serie (E13), wie
  im Kalender:
  `{ "freq": "monthly", "every": 1, "month_rule": "nth", "until": "2027-03-31" }`.
  - `freq`: `daily`, `weekly`, `monthly` oder `yearly`.
  - `every`: alle N Einheiten, Standard 1. Höchstens 30 Tage, 12 Wochen,
    12 Monate, 5 Jahre.
  - `weekdays` (nur `weekly`): ISO-Wochentage von 1 (Montag) bis 7 (Sonntag),
    etwa `[1, 2]`. Der Wochentag von `starts_at` (Ortszeit Berlin) muss dabei
    sein. Ohne: nur dieser Wochentag.
  - `month_rule` (nur `monthly` und `yearly`): `day` am gleichen Tag (Standard),
    `nth` am gleichen n-ten Wochentag (erster Samstag, nur bis zum 28.),
    `last` am letzten dieses Wochentags im Monat (nur in der letzten Woche).
    Gibt es den Tag in einem Monat nicht (31. im April), fällt der Termin dort
    aus, wie im Kalender.
  - `until` (freiwillig): letzter Tag `YYYY-MM-DD`, höchstens drei Jahre nach
    dem ersten Termin.
  Es stehen immer die nächsten zwei Termine fest, bei mehreren Wochentagen eine
  Woche. Jeder hat eine eigene Zusagenliste, wer die Serie angelegt hat, ist
  bei jedem dabei. Gleiche Uhrzeit auch über die Zeitumstellung. Nur der erste
  zählt zur Grenze von 10 Terminen am Tag. Ungültig: 400 mit
  `field: "recurrence"`.
- `category` (freiwillig, E23): Kategorie für eine frei eingetragene
  Aktivität, sonst leitet der Server sie aus der Aktivität ab. Unbekannt: 400
  mit `field: "category"`.
- `for_genders`, `min_age`, `max_age` (freiwillig, E24): Zielgruppe, etwa
  `["female"]`, 25, 40. Alter 16 bis 99. Alle drei Geschlechter heißt alle.
  Wer anlegt, muss selbst passen, sonst 400 mit `field: "audience"`.
- Ältere Form, weiter gültig: `repeat` `"weekly"` oder `"biweekly"`, dazu
  `repeat_days` wie `weekdays`.
- 201 mit dem neuen Termin. Wer anlegt, ist automatisch dabei.
- 409, wenn sich am selben Ort ein öffentlicher Termin überschneidet, und
  `force` nicht wahr ist. Es wird nichts gesperrt, die App bietet Anschließen
  oder trotzdem Anlegen an:

  ```json
  { "error": "Hier ist zu der Zeit schon etwas los.", "conflicts": [ { "id": "…", "title": "Fußball", "activity": "Fußball", "activity_label": "Fußball", "starts_at": "…", "going": 6, "max_participants": null, "status": "active" } ] }
  ```

- 400 mit `field` bei ungültiger Eingabe, 429 bei mehr als 10 Terminen am Tag.

### `PATCH /api/v1/events/:id`

Angemeldet, nur wer den Termin angelegt hat (sonst 403). Felder wie beim
Anlegen ohne `place_id` und `force`. Nicht angegebene Felder bleiben, `null`
leert ein freiwilliges Feld. Abgesagte oder vorbei: 400. Die Höchstzahl darf
nicht unter der Zahl der Zusagen liegen (400, `field: "max_participants"`).
Wird sie größer, rücken Wartende nach. Ändern sich Beginn oder Dauer, bekommen
alle Zugesagten und Wartenden eine Nachricht.

### `POST /api/v1/events/:id/join`

Angemeldet. Eingabe optional `{ "message": "Komme 10 Minuten später" }`. Ist
der Termin voll, landet man auf der Warteliste, `my_status` ist dann
`waiting`. Abgesagt oder vorbei: 400.

Passt man nicht zur Zielgruppe (E24), kommt 403 mit `field: "audience"` und
dem Grund. Wer den Termin angelegt hat, passt immer.

### `POST /api/v1/events/:id/leave`

Angemeldet. Absagen. Der Nächste auf der Warteliste rückt automatisch nach und
bekommt eine Nachricht.

### `POST /api/v1/events/:id/cancel`

Angemeldet, nur wer den Termin angelegt hat (sonst 403). Eingabe optional
`{ "reason": "Es regnet" }`. Alle Zugesagten und Wartenden bekommen eine
Nachricht. Schon abgesagt oder vorbei: 400.

### `POST /api/v1/series/:id/end`

Angemeldet, nur wer die Serie angelegt hat (sonst 403). Es entstehen keine
neuen Termine mehr, alle künftigen werden abgesagt und die Zugesagten
benachrichtigt. Antwort `{ "ok": true }`. Einen einzelnen Termin sagt
`POST /api/v1/events/:id/cancel` ab, die Serie läuft dann weiter.

### `POST /api/v1/series/:id/resume`

Angemeldet, nur wer die Serie angelegt hat. Startet eine pausierte Serie
wieder, die nächsten zwei Termine entstehen sofort. Nicht pausiert: 400.

## Nach dem Termin (E22)

### `POST /api/v1/events/:id/attendance`

Angemeldet, nur wer den Termin angelegt hat, nach dem Ende bis 30 Tage danach.
Eingabe `{ "present": ["<user-id>", …] }`: wer da war. Alle anderen Zusagen
gelten als nicht da. Wer angelegt hat, zählt als da, wenn noch jemand da war.
Wiederholbar. Antwort: der Termin.

### `POST /api/v1/events/:id/kudos`

Angemeldet. Abzeichen für jemanden, mit dem man bei diesem Termin war, nur
positiv: `{ "to": "<user-id>", "kinds": ["zuverlaessig", "freundlich"] }`. Arten:
`zuverlaessig`, `freundlich`, `puenktlich`. Setzt genau diese, leer nimmt alle
zurück. Beide müssen zugesagt haben und dürfen nicht als „nicht da“ bestätigt
sein, bis 30 Tage nach dem Ende (sonst 403). Antwort: der Termin.

## Gruppenchat (E21)

Die Gruppe ist der Termin: wer zugesagt hat oder wartet, und wer ihn angelegt
hat. Bei einer Serie gehört der Chat der Serie, dabei ist, wer bei irgendeinem
ihrer Termine zugesagt hat. Es gibt keine Direktnachrichten.

### `GET /api/v1/events/:id/chat`

Die neuesten 200 Nachrichten, älteste zuerst. Wer nicht zur Gruppe gehört
(auch ohne Anmeldung), bekommt nur die Zahl und eine leere Liste. Lesen setzt
den Chat auf „gelesen“. Die App fragt alle paar Sekunden nach, solange der Chat
offen ist.

```json
{
  "member": true,
  "series": true,
  "count": 1,
  "messages": [
    { "id": "c3a1…", "author": { "id": "5e0d…", "name": "Ben" },
      "body": "Bringt jemand einen Ball mit?", "created_at": "2026-11-13T17:00:00Z",
      "mine": false, "can_delete": true }
  ]
}
```

`author` ist `null`, wenn das Konto gelöscht wurde. `can_delete` ist wahr für
eigene Nachrichten, für die Person, die den Termin oder die Serie angelegt hat,
und für den Admin.

### `POST /api/v1/events/:id/chat`

Angemeldet. Eingabe `{ "body": "Ich komme zehn Minuten später" }`, 1 bis 2000
Zeichen. Antwort 201: die Nachricht wie oben. Nicht in der Gruppe: 403
„Sag zu, um mitzuschreiben.“ Höchstens 60 Nachrichten in der Stunde (429).
Fehler nennen `field: "body"`.

### `DELETE /api/v1/chat/:id`

Angemeldet. Löscht eine Nachricht, Rechte wie `can_delete` (sonst 403).
Antwort `{ "ok": true }`. Melden geht über `POST /api/v1/reports` mit
`target_type: "comment"`.

## Personen und Folgen (E6, E21)

Folgen ohne Anfrage. Folgen sich zwei gegenseitig, sind sie Freunde.

### `GET /api/v1/users/:id`

Eine Person, auch ohne Anmeldung. Unbekannt oder gesperrt: 404.

```json
{
  "id": "5e0d…", "name": "Ben", "is_me": false,
  "i_follow": true, "follows_me": true, "friends": true,
  "followers": 3, "following": 1,
  "events": [ { "id": "7d2f…", "title": "Fußball", "…": "wie GET /api/v1/events",
                "place": { "id": "1b0c…", "name": "Bolzplatz Ohligs" } } ]
}
```

`events` sind öffentliche Termine, die die Person angelegt oder zugesagt hat
und die nicht vorbei sind, höchstens 12.

`trust` (E22): `{ "member_since": "2026-10-02T08:00:00Z", "meetings": 8,
"attended": 8, "confirmed": 9, "kudos": { "zuverlaessig": 12, "freundlich": 5,
"puenktlich": 0 } }`. `meetings` sind bestätigte Treffen, `attended` von
`confirmed` die Zuverlässigkeit bei fremden Terminen.

### `POST /api/v1/users/:id/follow` und `DELETE /api/v1/users/:id/follow`

Angemeldet. Folgen und nicht mehr folgen. Antwort: die Person wie bei GET.
Sich selbst folgen: 400.

### `GET /api/v1/me/follows`

Angemeldet. `{ "following": [{ "id": "…", "name": "Ben", "friends": true }], "followers": [ … ] }`,
nach Namen sortiert.

## `POST /api/v1/activities/suggest`

Fehlende Aktivität vorschlagen, auch ohne Anmeldung: `{ "text": "Kubb" }`. Die
Liste bleibt fest und wird von Hand ergänzt (E4). Antwort 201 `{ "ok": true }`,
ohne Text 400.

## `POST /api/v1/feedback`

Ideen und Feedback aus der App, auch ohne Anmeldung:
`{ "text": "Dunkelmodus wäre schön", "app_version": "0.1.0 (1)" }`. Text 3 bis
4000 Zeichen, angemeldet höchstens 10 am Tag (429). Antwort 201 `{ "ok": true }`.
Ausgewertet wird gesammelt mit `npm run feedback`, nicht einzeln beantwortet.

## `POST /api/v1/reports`

Etwas melden. Geht auch ohne Anmeldung. Eingabe
`{ "target_type": "event", "target_id": "7d2f…", "reason": "Beleidigender Titel" }`.
`target_type` ist `event`, `user`, `place` oder `comment`. Antwort 201
`{ "ok": true }`. Ohne Grund 400, angemeldet höchstens 20 Meldungen am Tag (429).
