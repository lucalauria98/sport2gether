@AGENTS.md

# Arbeitsweise

Gilt für jede Sitzung, auch für Claude in GitHub Actions, wenn es ein Issue
bearbeitet.

## Erst lesen

- [KONZEPT.md](KONZEPT.md): Leitsätze L1 bis L5 und Entscheidungen E1 bis E17.
  Wer dagegen baut, baut falsch. Steht ein Issue im Widerspruch zum Konzept,
  im Issue nachfragen statt bauen.
- [ROADMAP.md](ROADMAP.md): Was in welche Version gehört.
- Die Anleitung zur installierten Next.js-Version in
  `node_modules/next/dist/docs/` (siehe AGENTS.md).

## Regeln für den Code

- **Sprache:** Oberfläche, Commits, Doku und Issues auf Deutsch. Kommentare im
  Code ohne Umlaute (`ae`, `oe`, `ue`), wie im Bestand.
- **Keine Anbieterbindung** (KONZEPT.md Abschnitt 7): Datenbank nur über
  `src/lib/db.ts`, Mail nur über `src/lib/mail.ts`. Kein Supabase-, Vercel-
  oder Brevo-spezifisches Feature.
- **Rechteprüfung im Anwendungscode**, nicht in der Datenbank.
- **Schema:** Änderungen in `src/lib/schema.sql`, und zwar idempotent
  (`create table if not exists`, `alter table ... add column if not exists`).
  Das Skript läuft bei jedem `npm run db:migrate` komplett.
- **Der Name** der App steht nur in `src/lib/brand.ts`. Nirgends sonst
  hart eintragen.
- **Keine neue Abhängigkeit** ohne Begründung im Pull Request.
- **Rechtstexte nie erfinden.** Impressum, Datenschutz und Nutzungsbedingungen
  bekommen Platzhalter, den Text liefert ein Mensch.

## iPhone-App (`ios/`)

- **Umfang eingefroren** in KONZEPT.md Abschnitt 1.1. Was dort unter "Nicht
  drin" steht, wird nicht gebaut, auch nicht nebenbei. Im Zweifel im Issue
  fragen.
- **Senkrechte Scheiben** (KONZEPT.md E18): Ein Issue geht von der Datenbank
  über `/api/v1` bis zum Knopf in der App. Nie nur eine Schicht.
- SwiftUI ab iOS 17, Swift 6. Das Projekt steht in `ios/project.yml`
  (XcodeGen), die `.xcodeproj` wird nie eingecheckt. Neue Swift-Dateien unter
  `ios/App/` werden automatisch aufgenommen.
- Die App spricht nur über `APIClient` mit dem Server. Prüfregeln und Rechte
  bleiben auf dem Server: Die App zeigt die Fehlermeldung des Servers an, statt
  selbst zu prüfen.
- Jeder Endpunkt unter `/api/v1` steht in `docs/api.md` (Pfad, Eingabe,
  Antwort mit Beispiel). Das ist der Vertrag zwischen Server und App.
- Der Name der App steht nur in `ios/project.yml` unter `APP_DISPLAY_NAME`.
- **In GitHub Actions kann Claude die App nicht bauen** (Linux). Die Prüfung
  `iOS` baut jeden Pull Request auf macOS. Ist sie rot, den Fehler aus ihrem
  Protokoll beheben.

## Vor jedem Commit

```
npm run typecheck
npm run selftest
npm run build
```

Alle drei müssen grün sein. Neue Kernlogik bekommt eine Prüfung in
`scripts/selftest.ts`.

## Abschluss eines Issues

1. Eintrag in [CHANGELOG.md](CHANGELOG.md) unter `[Unreleased]`, im Stil der
   bestehenden Einträge: was sich für Nutzer ändert, nicht welche Datei.
2. Status in [ROADMAP.md](ROADMAP.md) auf ✅ setzen, falls die Funktion dort
   steht.
3. **Pull Request selbst öffnen** mit `gh pr create`, Titel wie das Issue,
   `Closes #<Nummer>` in der Beschreibung und darunter in zwei, drei Sätzen,
   was man ausprobieren kann. Der Mensch prüft selbst, als Nutzer, also
   konkret: "In der App auf einen Ort tippen, dann auf den Termin, dann auf
   Zusagen: ...". Gibt es schon einen Pull Request zum Branch, keinen zweiten
   öffnen. Ein Pull Request ist **ein** Feature, beschreibbar in einem Satz.
4. Ist etwas unklar, eine Entscheidung nötig oder eine Rechtsfrage berührt:
   nicht raten, sondern im Issue fragen und aufhören.
