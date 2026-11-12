@AGENTS.md

# Arbeitsweise

Gilt auch für Claude in GitHub Actions.

- [KONZEPT.md](KONZEPT.md) ist bindend (Leitsätze, Entscheidungen, Abschnitt 1.1
  für den eingefrorenen Umfang der iPhone-App). Widerspricht ein Issue dem
  Konzept: im Issue fragen, nicht bauen.
- Deutsch in Oberfläche, Commits, Doku und Issues. Code-Kommentare ohne Umlaute.
- Keine Anbieterbindung: Datenbank nur über `src/lib/db.ts`, Mail nur über
  `src/lib/mail.ts`. Rechte und Prüfregeln im Servercode, nie in der Datenbank
  und nie nur in der App.
- `src/lib/schema.sql` läuft bei jedem `npm run db:migrate` komplett, also nur
  idempotente Änderungen.
- Der Name der App steht nur in `src/lib/brand.ts` und `ios/project.yml`
  (`APP_DISPLAY_NAME`).
- Neue Abhängigkeit nur mit Begründung im Pull Request.
- Rechtstexte nie erfinden, nur Platzhalter.

## iPhone-App

- Spricht nur über `APIClient` mit `/api/v1`. Jeder Endpunkt steht in
  `docs/api.md`, das ist der Vertrag. Die App zeigt Fehlertexte des Servers an.
- `ios/App.xcodeproj` wird aus `ios/project.yml` erzeugt (`xcodegen generate`)
  und nie eingecheckt.
- Claude in GitHub Actions kann sie nicht bauen (Linux). Die Prüfung `iOS`
  baut auf macOS; ist sie rot, den Fehler aus ihrem Protokoll beheben.

## Vor jedem Commit

`npm run typecheck`, `npm run selftest`, `npm run build` müssen grün sein. Neue
Kernlogik bekommt eine Prüfung in `scripts/selftest.ts`.

## Abschluss eines Issues

1. [CHANGELOG.md](CHANGELOG.md) unter `[Unreleased]`: was sich für Nutzer ändert.
2. [ROADMAP.md](ROADMAP.md): Status auf ✅, falls dort.
3. Pull Request selbst öffnen (`gh pr create`), Titel wie das Issue,
   `Closes #<Nummer>`, dazu zwei, drei Sätze, was man als Nutzer konkret
   ausprobiert ("In der App einen Termin öffnen, Zusagen, ..."). Der Mensch
   prüft vom Handy. Kein zweiter PR zum selben Branch.
4. Unklar, Entscheidung nötig oder Rechtsfrage: im Issue fragen und aufhören.
