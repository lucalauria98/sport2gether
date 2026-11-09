# Online gehen

Checkliste vom heutigen Stand bis zu einem Link, den du verschicken kannst.
Alles darin ist kostenlos, außer der Domain.

## 1. Domain kaufen

`<domain>` (zum Beispiel `<name>.de`) bei einem deutschen Registrar, etwa INWX, Hetzner oder netcup.
Rund 5 Euro im Jahr.

Worauf zu achten ist:

- **Whois-Schutz einschalten.** Sonst steht deine Privatadresse öffentlich in
  der Domainabfrage. Bei `.de` heißt das oft "Domain-Privacy" oder
  "Treuhandservice".
- **Automatische Verlängerung an.** Eine abgelaufene Domain ist nach ein paar
  Tagen weg, und dann sind alle QR-Codes tot.
- **Zugang zur DNS-Verwaltung prüfen.** Du brauchst ihn für Punkt 4. Bei allen
  drei genannten Anbietern ist er dabei.
- `<name>.app` gleich mitnehmen, falls du später eine App im Store willst.

## 2. Konten anlegen

| Dienst | Wofür | Kosten |
|---|---|---|
| GitHub | Code ablegen | kostenlos |
| Vercel | App betreiben, mit GitHub verbinden | kostenlos |
| Supabase | Datenbank, **Region Frankfurt** wählen | kostenlos |
| Brevo | Anmeldelinks verschicken | kostenlos, 300 am Tag |

## 3. Daten hochschieben

Aus dem Supabase-Projekt den Verbindungsstring holen, und zwar den über den
**Connection Pooler**, nicht die direkte Verbindung. Dann:

```
DATABASE_URL="postgresql://..." npm run db:push
```

Das kopiert alles und vergleicht danach jede Tabelle. Dauert wenige Minuten.

## 4. DNS-Einträge für den Mailversand

In Brevo die Domain `<domain>` eintragen. Brevo zeigt dann drei Arten von
Einträgen an, die beim Registrar in die DNS-Verwaltung gehören:

- **SPF** als TXT-Eintrag: sagt, wer im Namen der Domain senden darf.
- **DKIM** als TXT-Eintrag: unterschreibt jede Mail kryptografisch.
- **DMARC** als TXT-Eintrag: sagt, was mit gefälschten Mails passieren soll.

Die genauen Werte sind kontospezifisch, Brevo zeigt sie an. Nach dem Eintragen
dauert es bis zu 24 Stunden, meist wenige Minuten.

**Ohne diese drei Einträge landen Anmeldelinks im Spam.** Das ist der häufigste
Grund, warum ein Test scheitert, ohne dass jemand merkt warum.

## 5. Umgebungsvariablen in Vercel

```
DATABASE_URL=postgresql://...   (Pooler-Adresse aus Supabase)
DATABASE_POOL_MAX=3             (klein halten, Serverless öffnet viele Pools)
SMTP_URL=smtp://...             (aus Brevo)
NEXT_PUBLIC_APP_NAME=<name>         (leer = Voreinstellung aus src/lib/brand.ts)
NEXT_PUBLIC_APP_NAME_ACCENT=<teil>  (farbiger Teil im Logo, muss im Namen vorkommen; leer = einfarbig)
NEXT_PUBLIC_APP_TAGLINE=<satz>      (optional, steht hinter dem Namen im Seitentitel)
NEXT_PUBLIC_APP_CLAIM=<satz>        (optional, der Leitsatz der App)
MAIL_FROM=<name> <noreply@<domain>> (optional, ohne Angabe gilt der Name)
APP_URL=https://<domain>
NEXT_PUBLIC_MAP_STYLE=https://tiles.openfreemap.org/styles/liberty
NEXT_PUBLIC_MAP_CENTER_LNG=7.0075
NEXT_PUBLIC_MAP_CENTER_LAT=51.1660
NEXT_PUBLIC_MAP_ZOOM=13
ALLOW_INDEXING=                 (leer lassen im Testlauf, erst zum öffentlichen Start auf true)
```

`ALLOW_INDEXING` steuert die Auffindbarkeit: Ohne `true` verbietet
`robots.txt` alles, die Sitemap ist leer und jede Seite trägt `noindex`. Erst
wenn Impressum, Datenschutzerklärung und Nutzungsbedingungen stehen, auf `true`
setzen und neu ausliefern.

**Achtung:** Variablen mit `NEXT_PUBLIC_` werden beim Build eingesetzt. Eine
Änderung in Vercel wirkt erst nach einem **neuen Deploy** (Deployments,
"Redeploy").

## 6. Domain mit Vercel verbinden

In Vercel die Domain hinzufügen, Vercel nennt die nötigen DNS-Einträge.
HTTPS richtet Vercel selbst ein.

## 7. Vor dem ersten Link prüfen

- [ ] Anmeldung mit einer echten Adresse durchspielen, Mail kommt im
      Posteingang an, nicht im Spam
- [ ] Karte lädt und zeigt Orte
- [ ] Termin anlegen, zusagen, absagen
- [ ] Auf dem Handy öffnen, nicht nur am Rechner
- [ ] `<domain>/robots.txt` und `/sitemap.xml` erreichbar; im Testlauf
      steht in `robots.txt` `Disallow: /`

## Sicherung und Wiederherstellung

Eine GitHub Action sichert die Datenbank jeden Montag und auf Knopfdruck
(Actions, "Sicherung", "Run workflow"). Sie macht `pg_dump`, verschlüsselt die
Datei mit AES-256, spielt sie in einen frischen Postgres-Container zurück und
vergleicht die Zeilen jeder Tabelle. Weicht etwas ab, wird der Lauf rot. Die
verschlüsselte Datei liegt 90 Tage als Artifact am Lauf.

**Einrichten (einmalig):**

1. In GitHub unter Settings, Secrets and variables, Actions zwei Secrets
   eintragen: `DATABASE_URL` und `BACKUP_PASSPHRASE`.

   Für `DATABASE_URL` die Adresse des **Poolers im Session-Modus** nehmen
   (in Supabase unter Connect, "Session pooler", Port 5432). Nicht den
   Transaction-Pooler (Port 6543), an dem bricht `pg_dump` ab. Und nicht die
   direkte Verbindung: Die ist bei Supabase meist nur über IPv6 erreichbar,
   und die Rechner von GitHub Actions können kein IPv6. Das ist also eine
   andere Adresse als die der App in Vercel.

   `BACKUP_PASSPHRASE` ist ein langes Zufallspasswort. Zusätzlich im
   Passwortmanager ablegen: Ohne das Passwort ist jede Sicherung wertlos.
2. Oben in `.github/workflows/sicherung.yml` `PG_VERSION` auf die
   Postgres-Version bei Supabase setzen oder höher.

**Verhalten:**

- Fehlt `DATABASE_URL`, läuft der Ablauf an einer Testdatenbank (Migration,
  Demo-Daten, Sicherung, Rückspielen, Vergleich) und bleibt grün.
- Fehlt nur `BACKUP_PASSPHRASE`, wird der Lauf rot. Eine unverschlüsselte
  Sicherung entsteht nie.

**Von Hand wiederherstellen:**

```
# 1. Artifact "sicherung-<Nummer>" vom Lauf herunterladen und entpacken,
#    ergibt sicherung.dump.enc
# 2. Entschlüsseln (fragt nach dem Passwort aus BACKUP_PASSPHRASE)
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -in sicherung.dump.enc -out sicherung.dump
# 3. In eine leere Datenbank zurückspielen (pg_restore mindestens in der
#    Version der Sicherung)
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname "postgresql://..." sicherung.dump
# 4. Klartextdatei löschen, sie enthält E-Mail-Adressen
rm sicherung.dump
```

Danach `DATABASE_URL` der App auf die neue Datenbank stellen. Die Sicherung
enthält nur das Schema `public`, Supabase-eigene Bereiche entstehen im neuen
Projekt von selbst.

## Go-Live: was am Starttag einzustellen ist

Der Name steht erst am Starttag fest. Umbenennen ist keine Codeänderung:

1. **Domain** kaufen und mit Vercel verbinden (Punkt 1 und 6).
2. **DNS-Einträge** (SPF, DKIM, DMARC) für die Domain beim Versanddienst
   eintragen und prüfen (Punkt 4).
3. In Vercel setzen: `NEXT_PUBLIC_APP_NAME`, bei Bedarf
   `NEXT_PUBLIC_APP_NAME_ACCENT`, `NEXT_PUBLIC_APP_TAGLINE` und
   `NEXT_PUBLIC_APP_CLAIM`.
4. `APP_URL` auf `https://<domain>`.
5. `MAIL_FROM` auf `<name> <noreply@<domain>>`.
6. `ALLOW_INDEXING=true`, erst wenn Impressum, Datenschutzerklärung und
   Nutzungsbedingungen stehen.
7. **Neu deployen.** Ohne neuen Build bleibt der alte Name stehen.
8. Prüfen: Anmeldemail kommt mit neuem Namen und Absender an, Seitentitel und
   Logo zeigen den neuen Namen, `robots.txt` und `sitemap.xml` nennen die neue
   Domain.

## Was noch fehlt, bevor es öffentlich wird

Für einen geschlossenen Test mit Freunden reicht der Stand oben. Sobald
QR-Codes an Laternen hängen, ist es öffentlich, und dann sind Pflicht:

- Impressum
- Datenschutzerklärung
- Nutzungsbedingungen mit dem Mindestalter 16
- Konto löschen und Daten herunterladen

Siehe ROADMAP.md, Version 1.0.
