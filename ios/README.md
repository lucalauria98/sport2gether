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

iPhone per Kabel anschließen, in Xcode oben auswählen, ▶. Beim ersten Mal unter
Signing & Capabilities dein Team wählen. Ohne bezahltes Entwicklerkonto läuft
die App dort 7 Tage, danach neu aufspielen. Der Debug-Build erreicht
`localhost` auf dem Mac nicht, dafür `API_BASE_URL` auf die Vercel-Adresse
stellen.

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
