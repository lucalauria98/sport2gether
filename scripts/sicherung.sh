#!/usr/bin/env bash
# Sicherung der Datenbank: Dump, Verschluesselung, Rueckspielen, Zeilenvergleich.
#
# Erwartet als Umgebung:
#   DATABASE_URL         Quelle (beim Testlauf: die Testdatenbank)
#   BACKUP_PASSPHRASE    Passwort fuer die Verschluesselung
#   PG_VERSION           Postgres-Hauptversion fuer pg_dump und Wiederherstellung
#   BACKUP_FILE          Zieldatei (verschluesselt), Voreinstellung sicherung.dump.enc
#
# Es entsteht nie eine unverschluesselte Datei: pg_dump schreibt direkt in openssl.
# Die Wiederherstellung liest aus der verschluesselten Datei, prueft also den
# ganzen Weg. Weicht eine Zeilenzahl ab, endet das Skript mit Fehler.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL fehlt}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt - ohne Passwort wird keine Sicherung angelegt}"
: "${PG_VERSION:?PG_VERSION fehlt}"
FILE="${BACKUP_FILE:-sicherung.dump.enc}"
IMAGE="postgres:${PG_VERSION}"
RESTORE_NAME="sicherung-pruefung"
RESTORE_PORT=54329
RESTORE_URL="postgresql://postgres:pruefung@127.0.0.1:${RESTORE_PORT}/postgres"
export DATABASE_URL BACKUP_PASSPHRASE RESTORE_URL

cleanup() { docker rm -f "$RESTORE_NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

# Alle Postgres-Werkzeuge laufen im Postgres-Image, damit die Version stimmt.
# Verbindungsstrings gehen ueber die Umgebung, nie in die Kommandozeile.
# pgrun <URLVARIABLE> <shell-befehl>; der Befehl sieht die URL als $URL.
pgrun() {
  docker run --rm -i --network host -e "URL=${!1}" "$IMAGE" sh -c "$2"
}

echo "1/5 Dump (Postgres ${PG_VERSION}), direkt verschluesselt"
# Nur das Schema public: Supabase-eigene Schemas (auth, storage ...) gehoeren uns nicht.
pgrun DATABASE_URL 'pg_dump --format=custom --no-owner --no-privileges --schema=public "$URL"' \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$FILE"
test -s "$FILE" || { echo "Sicherung ist leer."; exit 1; }
echo "    $(wc -c < "$FILE") Bytes"

echo "2/5 Frischen Postgres-Container starten"
cleanup
docker run -d --name "$RESTORE_NAME" -e POSTGRES_PASSWORD=pruefung \
  -p "127.0.0.1:${RESTORE_PORT}:5432" "$IMAGE" >/dev/null
# Das Image startet erst einen Hilfsserver und dann den echten. Darum wiederholt
# pruefen, bis eine echte Verbindung ueber das Netz klappt.
ready=0
for i in $(seq 1 60); do
  if pgrun RESTORE_URL 'psql "$URL" -Atc "select 1"' >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[ "$ready" = 1 ] || { echo "Container wurde nicht bereit."; exit 1; }

echo "3/5 Entschluesseln und zurueckspielen"
# --clean --if-exists: Die Sicherung legt das Schema public an, das jede
# frische Datenbank schon hat. Ohne die beiden bricht pg_restore daran ab.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$FILE" \
  | pgrun RESTORE_URL 'pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$URL"'

echo "4/5 Tabellen der Quelle lesen"
TABLES=$(pgrun DATABASE_URL "psql \"\$URL\" -At -c \"select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1\"")
[ -n "$TABLES" ] || { echo "Keine Tabellen in der Quelle gefunden."; exit 1; }

echo "5/5 Zeilen je Tabelle vergleichen"
FAIL=0
printf '%-28s %10s %10s\n' Tabelle Quelle Rueckspiel
for t in $TABLES; do
  a=$(pgrun DATABASE_URL "psql \"\$URL\" -At -c 'select count(*) from public.\"$t\"'") || a="FEHLER"
  b=$(pgrun RESTORE_URL "psql \"\$URL\" -At -c 'select count(*) from public.\"$t\"'") || b="FEHLER"
  mark=""
  if [ "$a" = "FEHLER" ] || [ "$a" != "$b" ]; then mark="  <-- ABWEICHUNG"; FAIL=1; fi
  printf '%-28s %10s %10s%s\n' "$t" "$a" "$b" "$mark"
done

if [ "$FAIL" != 0 ]; then
  echo "Wiederherstellung stimmt nicht mit der Quelle ueberein."
  exit 1
fi
echo "Alle Tabellen stimmen ueberein."
