# Online gehen

Checkliste vom heutigen Stand bis zu einem Link, den du verschicken kannst.
Alles darin ist kostenlos, außer der Domain.

## 1. Domain kaufen

`trovafit.de` bei einem deutschen Registrar, etwa INWX, Hetzner oder netcup.
Rund 5 Euro im Jahr.

Worauf zu achten ist:

- **Whois-Schutz einschalten.** Sonst steht deine Privatadresse öffentlich in
  der Domainabfrage. Bei `.de` heißt das oft "Domain-Privacy" oder
  "Treuhandservice".
- **Automatische Verlängerung an.** Eine abgelaufene Domain ist nach ein paar
  Tagen weg, und dann sind alle QR-Codes tot.
- **Zugang zur DNS-Verwaltung prüfen.** Du brauchst ihn für Punkt 4. Bei allen
  drei genannten Anbietern ist er dabei.
- `trovafit.app` gleich mitnehmen, falls du später eine App im Store willst.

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

In Brevo die Domain `trovafit.de` eintragen. Brevo zeigt dann drei Arten von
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
MAIL_FROM=trovafit <noreply@trovafit.de>
APP_URL=https://trovafit.de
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

## 6. Domain mit Vercel verbinden

In Vercel die Domain hinzufügen, Vercel nennt die nötigen DNS-Einträge.
HTTPS richtet Vercel selbst ein.

## 7. Vor dem ersten Link prüfen

- [ ] Anmeldung mit einer echten Adresse durchspielen, Mail kommt im
      Posteingang an, nicht im Spam
- [ ] Karte lädt und zeigt Orte
- [ ] Termin anlegen, zusagen, absagen
- [ ] Auf dem Handy öffnen, nicht nur am Rechner
- [ ] `trovafit.de/robots.txt` und `/sitemap.xml` erreichbar; im Testlauf
      steht in `robots.txt` `Disallow: /`

## Was noch fehlt, bevor es öffentlich wird

Für einen geschlossenen Test mit Freunden reicht der Stand oben. Sobald
QR-Codes an Laternen hängen, ist es öffentlich, und dann sind Pflicht:

- Impressum
- Datenschutzerklärung
- Nutzungsbedingungen mit dem Mindestalter 16
- Konto löschen und Daten herunterladen

Siehe ROADMAP.md, Version 1.0.
