---
description: Zeigt, woran gerade gearbeitet wird und was offen ist
---

Zeig mir den aktuellen Stand. Kurz, keine Ausschweifungen.

1. Lies in ROADMAP.md den Abschnitt "Jetzt dran".
2. Lies `git log --oneline -5` und `git status --short`.

Dann antworte in genau dieser Form:

```
Version:     <aktuelle Version und Ziel>
Fertig wenn: <Fertig-Definition>
Offen:       <die offenen Punkte, einer pro Zeile>
Zuletzt:     <die letzten zwei Commits in Stichworten>
Ungesichert: <geaenderte Dateien, oder "nichts">
```

Danach genau einen Satz: welcher der offenen Punkte als naechstes dran
ist und warum. Keine Vorschlaege ausserhalb der offenen Punkte.
