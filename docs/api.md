# API für die iPhone-App (`/api/v1`)

Der Vertrag zwischen Server und App. Jeder Endpunkt unter `/api/v1` steht hier.

## Gemeinsame Regeln

- Antworten sind JSON (`Content-Type: application/json`).
- Zeitangaben sind ISO 8601 in UTC ohne Millisekunden, etwa `2026-09-12T16:30:00Z`.
- Fehler haben immer die Form `{ "error": "Text für Menschen" }` mit passendem
  Statuscode. Die App zeigt den Text an.
- Ids sind UUIDs. Eine Id, die es nicht gibt oder die ungültig ist, ergibt 404.
- Die Endpunkte in diesem Abschnitt brauchen keine Anmeldung.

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

## `GET /api/v1/places/:id`

Ein Ort mit seinen kommenden Terminen. Termine mit Sichtbarkeit „nur mit Link“
fehlen. Abgesagte Termine stehen drin, mit `status: "cancelled"`. Unbekannter oder
ausgeblendeter Ort: 404.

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

## `GET /api/v1/events/:id`

Ein Termin. Auch Termine mit Sichtbarkeit „nur mit Link“ sind über ihre Id
erreichbar. Unbekannter Termin oder ausgeblendeter Ort: 404.

```json
{
  "id": "7d2f6c3a-1c1e-4a7e-8d0b-3a6f6f0c2b44",
  "title": "Fußball",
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
  "going": 3,
  "max_participants": 10,
  "min_participants": 4,
  "waiting": 0,
  "status": "active",
  "cancel_reason": null
}
```

`going` ist die Zahl der Zusagen, `waiting` die Länge der Warteliste.
`description`, `max_participants`, `min_participants` und `cancel_reason` können
`null` sein. `cancel_reason` ist nur bei `status: "cancelled"` gefüllt.
