#!/usr/bin/env bash
# Richtet das Signieren fuer das eigene iPhone ein und laesst die Debug-App mit
# dem Entwicklungsserver auf diesem Mac sprechen. Schreibt zwei lokale Dateien,
# die nicht ins Repo gehoeren (siehe Config/Debug.xcconfig).
set -euo pipefail
cd "$(dirname "$0")/Config"

# Team aus dem Apple-Development-Zertifikat im Schluesselbund. Fehlt es: Xcode,
# Settings, Accounts, mit der Apple-ID anmelden.
cert=$(security find-certificate -c "Apple Development" -p 2>/dev/null || true)
team=$(printf '%s' "$cert" | openssl x509 -noout -subject 2>/dev/null | grep -oE 'OU ?= ?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$' || true)
if [ -z "$team" ]; then
  echo "Kein Apple-Development-Zertifikat gefunden. In Xcode unter Settings, Accounts mit der Apple-ID anmelden."
  exit 1
fi
printf 'DEVELOPMENT_TEAM = %s\n' "$team" > Team.xcconfig

# In xcconfig-Dateien beginnt // einen Kommentar, daher http:/$()/
host="$(scutil --get LocalHostName).local"
printf 'API_BASE_URL = http:/$()/%s:3000\n' "$host" > Local.xcconfig

echo "Team:   $team"
echo "Server: http://$host:3000  (im Hauptordner npm run dev starten)"
echo "Jetzt: cd ios && xcodegen generate"
