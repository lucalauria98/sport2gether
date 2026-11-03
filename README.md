# sport2gether

Finde frei zugängliche Sportplätze in deiner Nähe und verabrede dich dort mit
anderen. Nicht mehr allein trainieren.

Konzept, Entscheidungen und Begründungen stehen in [KONZEPT.md](KONZEPT.md).
Das ist die Quelle der Wahrheit. Was als Nächstes kommt, steht in
[ROADMAP.md](ROADMAP.md), was sich geändert hat, in [CHANGELOG.md](CHANGELOG.md).
Dieses Dokument erklärt nur, wie man das Projekt startet.

## Loslegen

```bash
npm install
cp .env.example .env
npm run db:migrate    # Schema anlegen
npm run db:import     # ~1.100 Sportstätten aus OpenStreetMap laden (dauert ~1 Min.)
npm run db:seed       # Demo-Termine, damit die Karte nicht leer ist
npm run dev
```

Dann http://localhost:3000 öffnen.

**Anmelden:** Unter `/anmelden` eine beliebige E-Mail-Adresse eintragen. Es wird
noch nichts versendet, der Anmeldelink erscheint direkt auf der Seite und
zusätzlich in der Konsole.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver |
| `npm run build` | Produktionsbau |
| `npm run selftest` | Prüft Warteliste, Nachrücken, Konflikterkennung und Absage |
| `npm run typecheck` | TypeScript ohne Ausgabe |
| `npm run db:migrate` | Schema anlegen oder ergänzen |
| `npm run db:import` | Orte aus OpenStreetMap laden, wiederholbar |
| `npm run db:seed` | Demo-Termine anlegen |
| `npm run db:reset` | Datenbank wegwerfen und neu aufbauen |

## Gebiete

Der Import lädt beliebig viele Städte nacheinander. Die Liste steht in `.env`:

```
OSM_IMPORT_AREAS=Solingen,Wuppertal,Remscheid,Leverkusen,Hilden,Haan,Langenfeld (Rheinland),Monheim am Rhein,Leichlingen,Düsseldorf,Köln
```

Jeder Name ist eine Verwaltungsgrenze in OpenStreetMap, kreisfreie Stadt
oder Gemeinde. Große Städte brauchen einige Minuten. Die Karte weiß, welche
Gebiete geladen sind, und sagt es, wenn man außerhalb schaut. Erneutes
Ausführen aktualisiert und lässt Korrekturen von Menschen stehen.

Ein Ort merkt sich sein Gebiet in `place.import_area`. Der Import räumt nur
innerhalb des eigenen Gebiets auf, **nicht** innerhalb eines Rechtecks, denn
Stadtrechtecke überlappen sich stark. Wer das ändert, blendet die Nachbarstadt
aus.

Witzhelden hat in OpenStreetMap keine eigene Grenze, es ist ein Ortsteil von
Leichlingen. Also Leichlingen laden.

## Zugänglichkeit

Jeder Ort wird eingestuft: `public`, `school`, `club` oder `commercial`. Die
Karte zeigt standardmäßig nur öffentliche Plätze, der Rest ist über die Leiste
"Zeigen" zuschaltbar. Die Einstufung steckt in `accessLevelFrom` in
`src/lib/activities.ts` und stützt sich auf die Geländeart aus OSM, die Tags
`club` und `operator:type` sowie den Namen.

## Der Name

Der endgültige Name steht noch nicht fest. Im Code steht der Name an **genau
einer Stelle**, in `src/lib/brand.ts`, und kommt dort aus Umgebungsvariablen:
`NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_NAME_ACCENT` (der farbige Teil im
Logo), `NEXT_PUBLIC_APP_TAGLINE` und `NEXT_PUBLIC_APP_CLAIM`. Umbenennen heißt:
Variablen ändern und neu ausliefern, keine Codeänderung. Die Werte werden beim
Build eingesetzt, eine Änderung wirkt also erst nach einem neuen Deploy.

Was dabei **nicht** mitwandert und extra angefasst werden muss:

- Domain und DNS-Einträge beim Versanddienst
- `MAIL_FROM` (ohne eigene Angabe gilt der Name) und `APP_URL` in der Umgebung
- der Name des Supabase-Projekts, nur kosmetisch
- gedruckte QR-Codes, falls schon welche hängen

**Die eigentliche Frist ist der Tag, an dem die ersten QR-Codes gedruckt
werden.** Bis dahin kostet eine Umbenennung Minuten, danach klebt der alte Name
an Laternen.

## Suchmaschinen

Standardmäßig ist die App für Suchmaschinen gesperrt: `robots.txt` verbietet
alles, die Sitemap ist leer, die Seiten tragen `noindex`. Zum öffentlichen
Start `ALLOW_INDEXING=true` in der Umgebung setzen, dann gilt das Verhalten
aus Leitsatz L5 (Orte und Termine auffindbar).

## E-Mail-Versand

Läuft über SMTP, nicht über die Schnittstelle eines einzelnen Anbieters. Damit
sprechen Brevo, Mailjet, Scaleway, Postmark und jeder eigene Server, und ein
Wechsel ist eine Zeile in der `.env`:

```
SMTP_URL=smtp://BENUTZER:PASSWORT@smtp-relay.brevo.com:587
MAIL_FROM=<name> <noreply@<domain>>
```

Ohne `SMTP_URL` wird nichts versendet. In der Entwicklung erscheint der
Anmeldelink dann direkt auf der Seite. In Produktion ohne `SMTP_URL`
verweigert die Anmeldung ehrlich den Dienst, statt still ins Leere zu laufen.

Jede Nachricht landet **immer zuerst** in der Tabelle `outbox` und wird erst
danach versendet. Scheitert der Versand, bricht der Vorgang nicht ab: eine
Zusage soll nicht daran hängen, dass der Mailserver klemmt. Was versendet
wurde, trägt `sent_at`.

**Wichtig für die Zustellbarkeit:** Anmeldelinks müssen ankommen, sonst kommt
niemand hinein. Dafür braucht es eine eigene Domain mit SPF-, DKIM- und
DMARC-Einträgen. Von einer Freemail-Adresse zu senden landet im Spam.

## Umzug auf einen echten Postgres

Der Schritt aus Leitsatz L3, als Befehl. Er kopiert die lokale Datenbank auf
einen echten Server und vergleicht danach jede Tabelle:

```
DATABASE_URL=postgresql://... npm run db:push
```

Danach dieselbe `DATABASE_URL` in der Umgebung der Anwendung setzen. **Am Code
ändert sich nichts.** Geprüft: die vollständige Anwendung läuft unverändert
gegen einen echten Postgres, 16.195 Zeilen kopiert, alle Tabellen identisch.

`--truncate` leert das Ziel vorher. Ohne die Angabe werden vorhandene Zeilen
übersprungen, ein abgebrochener Lauf lässt sich also gefahrlos wiederholen.
Die Quelle wird nur gelesen.

**Bei Supabase und Vercel zusätzlich beachten:** den Verbindungs-Pooler nehmen,
nicht die direkte Verbindung, und die Poolgröße klein halten. Bei Serverless
läuft je Instanz ein eigener Pool, sonst sind die Verbindungen der Datenbank
schnell aufgebraucht:

```
DATABASE_POOL_MAX=3
```

## Datenbank

Ohne `DATABASE_URL` läuft **PGlite** aus `./.data`. Das ist echtes Postgres als
WASM im selben Prozess, ohne Installation, ohne Docker.

Mit `DATABASE_URL` spricht dieselbe Anwendung mit einem echten Postgres-Server.
Das SQL ist identisch. Genau das ist der Migrationspfad aus
[KONZEPT.md Abschnitt 7](KONZEPT.md).

> **Achtung:** PGlite sperrt sein Verzeichnis. Solange `npm run dev` läuft, kann
> kein zweiter Prozess auf `./.data` zugreifen. Skripte also entweder bei
> gestopptem Server ausführen oder mit einem eigenen `PGLITE_DIR`.

## Karte

Der Kartenstil ist **eine einzige Einstellung** in `.env`:

```
NEXT_PUBLIC_MAP_STYLE=https://tiles.openfreemap.org/styles/liberty
```

Voreinstellung ist OpenFreeMap: kostenlos, ohne Schlüssel, ohne Sitzungslimit.
Der Wechsel auf MapTiler oder selbst gehostete Kacheln ist eine Zeile.

MapLibre braucht seinen Web Worker als eigene Datei. Die liegt unter
`public/maplibre/` und wird vor `dev` und `build` automatisch aus
`node_modules` kopiert. Fehlt sie, bleibt die Karte leer.

## Aufbau

```
src/lib/          Datenzugriff, Anmeldung, Geschäftslogik
  db.ts           Treiberwechsel PGlite <-> Postgres
  schema.sql      Schema
  activities.ts   Feste Ausstattungsliste und OSM-Zuordnung
  events.ts       Zusagen, Warteliste, Nachrücken, Konflikterkennung
  actions.ts      Alle schreibenden Vorgänge
src/app/          Seiten
src/components/   Karte, Formulare, Bausteine
scripts/          Migration, OSM-Import, Demo-Daten, Selbsttest
```

**Regel, die für jede Änderung gilt:** Der Browser spricht ausschließlich mit
eigenem Servercode, niemals direkt mit einem Anbieter. Die Rechteprüfung liegt
im Anwendungscode, nicht in der Datenbank. Die vollständige Prüfliste steht in
[KONZEPT.md Abschnitt 7](KONZEPT.md).

## Was noch fehlt

Siehe [KONZEPT.md Abschnitt 12](KONZEPT.md). Die größten Lücken sind
Serientermine, Abos mit Benachrichtigungen, E-Mail-Versand und die Rechtstexte.
