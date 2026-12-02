---
description: Einen erledigten Punkt abschliessen - ROADMAP, CHANGELOG, Commit
---

Ein Arbeitspunkt ist fertig. Schliesse ihn sauber ab.

Was fertig ist: $ARGUMENTS

Schritte, in dieser Reihenfolge:

1. **Pruefen, ob es wirklich fertig ist.** Fuehre aus:
   `npm run typecheck && npm run selftest && npm run build`
   Ist etwas rot, hier abbrechen und melden. Nichts eintragen.

2. **ROADMAP.md.** Im Abschnitt "Jetzt dran" den erledigten Punkt aus der
   Zeile "Offen" entfernen. Steht die Funktion zusaetzlich in einer
   Versionstabelle, dort den Stand auf ✅ setzen.
   Gibt es keinen Abschnitt "Jetzt dran", sag es und mach mit 3 weiter.

3. **CHANGELOG.md.** Eintrag unter `[Unreleased]` → `### Hinzugefuegt`
   (oder Geaendert/Behoben, je nachdem). Im Stil der bestehenden Eintraege:
   fetter Kurztitel, dann was sich fuer Nutzer aendert - nicht welche Datei
   geaendert wurde.

4. **Committen.** Auf Deutsch, eine Zeile, beschreibt die Nutzeraenderung.
   Nur die Dateien, die zu diesem Punkt gehoeren.

5. **Melden** in zwei Saetzen: was eingetragen wurde und was in "Offen"
   noch steht.

Keine neuen Funktionen, keine Aufraeumarbeiten nebenbei. Nur abschliessen.
