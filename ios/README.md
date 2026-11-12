# iPhone-App

SwiftUI ab iOS 17. Spricht nur mit dem eigenen Server über `/api/v1`, nie
direkt mit der Datenbank. Der Vertrag mit dem Server steht in
[docs/api.md](../docs/api.md).

## Starten

```
brew install xcodegen      # einmalig
cd ios
xcodegen generate          # erzeugt App.xcodeproj, nach jeder Änderung an project.yml
open App.xcodeproj
```

In Xcode oben ein iPhone im Simulator wählen und auf ▶ drücken.

**Debug** spricht mit `http://localhost:3000`, also vorher im Hauptordner
`npm run dev` starten. **Release** spricht mit der Vercel-Adresse. Beides steht
in `project.yml` unter `API_BASE_URL`.

## Auf dem eigenen iPhone

Einmalig:

1. Am iPhone unter Einstellungen, Datenschutz & Sicherheit den
   **Entwicklermodus** einschalten (erscheint, sobald das iPhone einmal per
   Kabel mit Xcode verbunden war).
2. In Xcode unter Settings, Accounts mit der Apple-ID anmelden.
3. `ios/geraet-einrichten.sh` ausführen. Es trägt dein Team zum Signieren ein
   und lässt die Debug-App mit dem Server auf diesem Mac sprechen
   (`http://<Mac-Name>.local:3000`). Beide Werte landen in
   `Config/Team.xcconfig` und `Config/Local.xcconfig`, die nicht ins Repo
   gehören.
4. `xcodegen generate`, in Xcode das iPhone wählen, ▶.
5. Beim ersten Start am iPhone unter Einstellungen, Allgemein, VPN &
   Geräteverwaltung dem eigenen Entwicklerprofil vertrauen.

iPhone und Mac müssen im selben WLAN sein, und im Hauptordner muss
`npm run dev` laufen. Ohne bezahltes Entwicklerkonto läuft die App 7 Tage,
danach neu aufspielen.

## Tests

```
xcodebuild test -project App.xcodeproj -scheme App \
  -destination "platform=iOS Simulator,name=iPhone 17 Pro"
```

Auf GitHub baut und testet `.github/workflows/ios.yml` bei jeder Änderung unter
`ios/`.

## Name der App

Steht nur in `project.yml` unter `APP_DISPLAY_NAME`. Die Bundle-ID
`de.lucalauria.sport2gether` sieht niemand und bleibt auch nach einer
Umbenennung gleich.
