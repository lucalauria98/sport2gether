/**
 * Selbsttest der Kernlogik gegen eine frische Datenbank.
 *
 * Laeuft in einem eigenen PGlite-Verzeichnis und fasst die
 * Entwicklungsdatenbank nicht an. Aufruf: npm run selftest
 *
 * Geprueft wird, was am ehesten falsch sein kann:
 *   - Warteliste und automatisches Nachruecken (KONZEPT.md E12)
 *   - Konfliktanzeige bei Ueberschneidung (KONZEPT.md E14)
 *   - Absage benachrichtigt alle
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadEnv } from './env.ts'

loadEnv()

const dir = mkdtempSync(join(tmpdir(), 's2g-selftest-'))
process.env.PGLITE_DIR = dir
process.env.DATABASE_URL = ''

const { query, queryOne, exec, execScript, closeDb } = await import('../src/lib/db.ts')
const ev = await import('../src/lib/events.ts')

let failures = 0
let checks = 0

function check(label: string, actual: unknown, expected: unknown) {
  checks++
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : '  FEHL'} ${label}${ok ? '' : `  (erwartet ${JSON.stringify(expected)}, war ${JSON.stringify(actual)})`}`)
}

await execScript(readFileSync(new URL('../src/lib/schema.sql', import.meta.url), 'utf8'))

// --- Testdaten -------------------------------------------------------------

async function makeUser(name: string): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `insert into app_user (email, display_name) values ($1, $2) returning id`,
    [`${name.toLowerCase()}@test.local`, name],
  )
  return row!.id
}

const [anna, ben, cem, dana] = await Promise.all([
  makeUser('Anna'),
  makeUser('Ben'),
  makeUser('Cem'),
  makeUser('Dana'),
])

const place = await queryOne<{ id: string }>(
  `insert into place (name, lat, lon, source, features)
   values ('Bolzplatz Teststraße', 51.166, 7.0075, 'osm', '{fussball}') returning id`,
)

const start = new Date(Date.now() + 3 * 86_400_000)

const event = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, duration_min,
                      max_participants, min_participants, visibility, share_slug)
   values ($1, $2, 'Fußball', $3, 90, 2, 2, 'public', 'testslug1') returning id`,
  [place!.id, anna, start],
)
const eventId = event!.id

// --- Warteliste (KONZEPT.md E12) ------------------------------------------

console.log('\nWarteliste und Nachruecken')

check('Anna sagt zu', await ev.joinEvent(eventId, anna, null), 'in')
check('Ben sagt zu', await ev.joinEvent(eventId, ben, 'komme direkt von der Arbeit'), 'in')
check('Cem kommt auf die Warteliste', await ev.joinEvent(eventId, cem, null), 'waiting')
check('Dana kommt dahinter', await ev.joinEvent(eventId, dana, null), 'waiting')
check('Stand: 2 dabei, 2 warten', await ev.counts(eventId), { going: 2, waiting: 2 })

// Ben aendert nur seine Nachricht. Er darf dadurch nicht auf die Warteliste
// rutschen und nicht seinen Platz in der Reihenfolge verlieren.
check('Ben aendert die Nachricht', await ev.joinEvent(eventId, ben, 'doch puenktlich'), 'in')
check('Stand unveraendert', await ev.counts(eventId), { going: 2, waiting: 2 })

await ev.leaveEvent(eventId, anna)
check('Nach Annas Absage rueckt genau einer nach', await ev.counts(eventId), {
  going: 2,
  waiting: 1,
})

const afterPromote = await ev.participants(eventId)
check(
  'Cem ist nachgerueckt, nicht Dana',
  afterPromote.filter((p) => p.status === 'in').map((p) => p.display_name).sort(),
  ['Ben', 'Cem'],
)
check(
  'Dana wartet weiter',
  afterPromote.filter((p) => p.status === 'waiting').map((p) => p.display_name),
  ['Dana'],
)

const mail = await query<{ subject: string; to_email: string }>(
  `select subject, to_email from outbox order by created_at`,
)
check('Cem wurde ueber das Nachruecken benachrichtigt', mail.length, 1)
check('und zwar an die richtige Adresse', mail[0]?.to_email, 'cem@test.local')

// Anna kommt zurueck. Sie muss hinten anstehen, nicht vorne.
check('Anna sagt erneut zu', await ev.joinEvent(eventId, anna, null), 'waiting')
const queue = (await ev.participants(eventId))
  .filter((p) => p.status === 'waiting')
  .map((p) => p.display_name)
check('Reihenfolge der Warteliste stimmt', queue, ['Dana', 'Anna'])

// --- Konfliktanzeige (KONZEPT.md E14) -------------------------------------

console.log('\nKonfliktanzeige')

const overlapStart = new Date(start.getTime() + 30 * 60_000)
const hits = await ev.overlapping(place!.id, overlapStart, 60)
check('Ueberschneidung wird erkannt', hits.length, 1)

const laterStart = new Date(start.getTime() + 5 * 3_600_000)
const noHits = await ev.overlapping(place!.id, laterStart, 60)
check('Kein Konflikt bei spaeterem Termin', noHits.length, 0)

const self = await ev.overlapping(place!.id, overlapStart, 60, eventId)
check('Das eigene Event zaehlt nicht als Konflikt', self.length, 0)

// --- Absage ---------------------------------------------------------------

console.log('\nAbsage')

await exec('delete from outbox')
await ev.cancelEvent(eventId, 'Regen')

const after = await ev.getEvent(eventId)
check('Status ist abgesagt', after?.status, 'cancelled')
check('Begruendung gespeichert', after?.cancel_reason, 'Regen')

const cancelMails = await query<{ to_email: string }>('select to_email from outbox')
check(
  'Alle Zusagen und Wartenden wurden informiert',
  cancelMails.map((m) => m.to_email).sort(),
  ['anna@test.local', 'ben@test.local', 'cem@test.local', 'dana@test.local'],
)

// --- Abos, Folgen, Posteingang (E8, E6 Ergaenzung) ------------------------

console.log('\nAbos und Folgen')

const subs = await import('../src/lib/subscriptions.ts')
const follows = await import('../src/lib/follows.ts')
const fanout = await import('../src/lib/fanout.ts')

// Dana: Fussball im Umkreis von 2 km um den Platz. Ben folgt dem Platz.
// Cem folgt Anna. Tim (neu) hat ein Umkreis-Abo nur fuer Yoga.
const tim = await makeUser('Tim')
await subs.createRadiusSubscription(dana, 51.166, 7.0075, 2000, ['fussball'])
await subs.followPlace(ben, place!.id)
await follows.followUser(cem, anna)
await subs.createRadiusSubscription(tim, 51.166, 7.0075, 2000, ['yoga'])

const hit = await subs.subscribersForEvent({
  place_id: place!.id,
  lat: 51.166,
  lon: 7.0075,
  activityKey: 'fussball',
  exclude: anna,
})
check('Dana (Umkreis, Fussball) und Ben (Ort) werden gefunden', hit.sort(), [ben, dana].sort())

const farAway = await subs.subscribersForEvent({
  place_id: 'a0000000-0000-0000-0000-000000000000',
  lat: 51.2,
  lon: 7.2,
  activityKey: 'fussball',
  exclude: anna,
})
check('Ein Termin 15 km weiter trifft niemanden', farAway, [])

const yoga = await subs.subscribersForEvent({
  place_id: place!.id,
  lat: 51.166,
  lon: 7.0075,
  activityKey: 'yoga',
  exclude: anna,
})
check('Yoga trifft Ben (alle) und Tim (Yoga), nicht Dana', yoga.sort(), [ben, tim].sort())

// Anna legt einen neuen oeffentlichen Termin an.
await exec('delete from notification')
const ev2 = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, duration_min, visibility, share_slug)
   values ($1, $2, 'Fußball', $3, 90, 'public', 'testslug2') returning id`,
  [place!.id, anna, new Date(Date.now() + 4 * 86_400_000)],
)
const reached = await fanout.fanOutNewEvent(ev2!.id)
check('Drei Leute erfahren davon: Ben, Dana, Cem', reached, 3)

const inbox = await query<{ user_id: string; kind: string }>(
  'select user_id, kind from notification order by user_id',
)
check(
  'Jede Person genau eine Nachricht im Posteingang',
  inbox.map((n) => n.user_id).sort(),
  [ben, cem, dana].sort(),
)
check('Anna selbst bekommt nichts', inbox.some((n) => n.user_id === anna), false)

// Cem folgt Anna: wenn Anna irgendwo zusagt, erfaehrt Cem es.
await exec('delete from notification')
await ev.joinEvent(ev2!.id, anna, null)
await fanout.fanOutJoin(ev2!.id, anna)
const joinInbox = await query<{ user_id: string }>('select user_id from notification')
check('Zusage von Anna erreicht Cem', joinInbox.map((n) => n.user_id), [cem])

// Private Termine loesen nichts aus.
await exec('delete from notification')
const priv = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, duration_min, visibility, share_slug)
   values ($1, $2, 'Fußball', $3, 90, 'link', 'testslug3') returning id`,
  [place!.id, anna, new Date(Date.now() + 5 * 86_400_000)],
)
check('Privater Termin erreicht niemanden', await fanout.fanOutNewEvent(priv!.id), 0)

// --- Zusammenfassung von OSM-Objekten (cluster.ts) ------------------------

console.log('\nZuordnung von OSM-Tags')

const act = await import('../src/lib/activities.ts')
check('Spielfeld ohne Sportart ist ein Bolzplatz', act.featuresFromOsmTags({ leisure: 'pitch' }), ['fussball'])
check('Reitplatz ist Reiten, nicht Fussball', act.featuresFromOsmTags({ leisure: 'pitch', sport: 'equestrian' }), ['reiten'])
check('Unbekannte Sportart bleibt leer statt Fussball', act.featuresFromOsmTags({ leisure: 'pitch', sport: 'shooting' }), [])
check('Kombiplatz traegt beides', act.featuresFromOsmTags({ leisure: 'pitch', sport: 'soccer;basketball' }).sort(), ['basketball', 'fussball'])
check('Unbekannte Werte werden gemeldet', act.unknownSports({ sport: 'soccer;karting' }), ['karting'])

console.log('\nZugaenglichkeit')

check('Bolzplatz ohne Hinweise ist oeffentlich', act.accessLevelFrom({ leisure: 'pitch' }), 'public')
check(
  'Schulgelaende als Elternart',
  act.accessLevelFrom({}, { parentKind: 'school', name: 'Sportplatz' }),
  'school',
)
check(
  'Schule am Namen erkannt',
  act.accessLevelFrom({ leisure: 'pitch', name: 'Gesamtschule Musterstadt' }),
  'school',
)
check(
  'Verein am e.V. erkannt',
  act.accessLevelFrom({ leisure: 'sports_centre', name: 'Ohligser Turnverein e.V. 1888' }),
  'club',
)
check('Verein am Tag club=* erkannt', act.accessLevelFrom({ club: 'sport' }), 'club')
check(
  'Verein an operator:type erkannt',
  act.accessLevelFrom({ 'operator:type': 'club' }),
  'club',
)
check('SV im Namen', act.accessLevelFrom({ name: 'SV Musterstadt' }), 'club')
check(
  'Kostenpflichtig, wenn nichts anderes zutrifft',
  act.accessLevelFrom({ leisure: 'golf_course', name: 'Golfanlage' }, { isPaid: true }),
  'commercial',
)
check(
  'Schule schlaegt Verein',
  act.accessLevelFrom({ club: 'sport', name: 'Gymnasium am Park' }),
  'school',
)
// Ein Strassenname darf keinen Schulhof erzeugen. Deshalb steht in der
// Erkennung "schule\\b" mit Wortgrenze und nicht blosses "schul".
check(
  'Strassenname "Schulstraße" macht keinen Schulhof',
  act.accessLevelFrom({ leisure: 'pitch', name: 'Bolzplatz Schulstraße' }),
  'public',
)
check(
  'Grundschule im Plural wird erkannt',
  act.accessLevelFrom({ name: 'Gemeinschaftsgrundschulen Witzhelden' }),
  'school',
)
check(
  '"Schützenplatz" ist kein Verein',
  act.accessLevelFrom({ leisure: 'pitch', name: 'Bolzplatz Ohligser Schützenplatz' }),
  'club',
)

console.log('\nZusammenfassung von OSM-Objekten')

const cl = await import('../src/lib/cluster.ts')

// Quadrat von rund 100 x 100 m um 51.166 / 7.0075
const dLat = 100 / 111_320
const dLon = 100 / (111_320 * Math.cos((51.166 * Math.PI) / 180))
const square = [
  { lat: 51.166, lon: 7.0075 },
  { lat: 51.166 + dLat, lon: 7.0075 },
  { lat: 51.166 + dLat, lon: 7.0075 + dLon },
  { lat: 51.166, lon: 7.0075 + dLon },
  { lat: 51.166, lon: 7.0075 },
]
check('Punkt im Quadrat', cl.pointInRing({ lat: 51.166 + dLat / 2, lon: 7.0075 + dLon / 2 }, square), true)
check('Punkt ausserhalb', cl.pointInRing({ lat: 51.166 + dLat * 2, lon: 7.0075 }, square), false)
check('Flaeche rund 1 ha', Math.round(cl.ringAreaHa(square) * 10) / 10, 1)

// Elf Tennisplaetze im Abstand von 18 m, dazu ein Platz 300 m weiter.
const courts = Array.from({ length: 11 }, (_, i) => ({
  lat: 51.17,
  lon: 7.0 + (i * 18) / (111_320 * Math.cos((51.17 * Math.PI) / 180)),
  id: i,
}))
courts.push({ lat: 51.17 + 300 / 111_320, lon: 7.0, id: 99 })
const grouped = cl.singleLinkage(courts, 45)
check('Zwei Gruppen: die Anlage und der ferne Platz', grouped.length, 2)
check(
  'Die Anlage hat elf Mitglieder',
  grouped.map((g) => g.length).sort((a, b) => b - a),
  [11, 1],
)
check(
  'Entfernung 18 m wird als 18 m gemessen',
  Math.round(cl.distanceM(courts[0]!, courts[1]!)),
  18,
)

// Zwoelf Spielplaetze in einer Reihe, je 90 m: eine Kette von fast 1 km.
const chain = Array.from({ length: 12 }, (_, i) => ({
  lat: 51.17 + (i * 90) / 111_320,
  lon: 7.0,
}))
check('Ohne Obergrenze eine einzige Kette', cl.singleLinkage(chain, 100).length, 1)
const capped = cl.singleLinkageCapped(chain, 100, 200)
check('Mit Obergrenze mehrere Gruppen', capped.length > 1, true)
check(
  'Keine Gruppe breiter als 200 m',
  capped.every((g) => cl.spanM(g) <= 200),
  true,
)
check(
  'Kein Punkt geht verloren',
  capped.reduce((n, g) => n + g.length, 0),
  12,
)

// --- Aufraeumen abgelaufener Anmeldedaten ------------------------------------

const authMod = await import('../src/lib/auth.ts')
const purgeUser = await makeUser('Purge')
await exec(`insert into login_token (token, email, expires_at) values ('alt', 'a@b.de', now() - interval '1 day'), ('neu', 'a@b.de', now() + interval '1 day')`)
await exec(`insert into user_session (id, user_id, expires_at) values ('salt', $1, now() - interval '1 day'), ('sneu', $1, now() + interval '1 day')`, [purgeUser])
check('Aufraeumen laeuft beim ersten Aufruf', await authMod.maybePurgeExpired(1_000_000_000_000), true)
check('Abgelaufene Tokens weg, gueltige bleiben', (await query<{ token: string }>('select token from login_token')).map((r) => r.token), ['neu'])
check('Abgelaufene Sitzungen weg, gueltige bleiben', (await query<{ id: string }>('select id from user_session')).map((r) => r.id), ['sneu'])
check('Innerhalb einer Stunde kein zweites Aufraeumen', await authMod.maybePurgeExpired(1_000_000_000_000 + 59 * 60_000), false)
check('Nach einer Stunde wieder', await authMod.maybePurgeExpired(1_000_000_000_000 + 61 * 60_000), true)

// --- Begrenzung der Anmeldelinks -----------------------------------------------

await exec('delete from login_token')
const addTok = (n: string, email: string, ip: string | null, ageMin: number) =>
  exec(`insert into login_token (token, email, expires_at, ip, created_at) values ($1, $2, now() + interval '1 day', $3, now() - make_interval(mins => $4::int))`, [n, email, ip, ageMin])
for (let i = 0; i < 2; i++) await addTok(`e${i}`, 'x@b.de', null, 5)
check('Zwei Links: Adresse noch frei', await authMod.isRateLimited('x@b.de', null), false)
await addTok('e2', 'x@b.de', null, 5)
check('Drei Links in 30 Minuten: Adresse gesperrt', await authMod.isRateLimited('x@b.de', null), true)
check('Andere Adresse bleibt frei', await authMod.isRateLimited('y@b.de', null), false)
await exec(`update login_token set created_at = now() - interval '31 minutes'`)
check('Aeltere Links zaehlen nicht mehr', await authMod.isRateLimited('x@b.de', null), false)
for (let i = 0; i < 9; i++) await addTok(`i${i}`, `u${i}@b.de`, '1.2.3.4', 20)
check('Neun Links von einer IP: noch frei', await authMod.isRateLimited('neu@b.de', '1.2.3.4'), false)
await addTok('i9', 'u9@b.de', '1.2.3.4', 55)
check('Zehn Links in einer Stunde: IP gesperrt', await authMod.isRateLimited('neu@b.de', '1.2.3.4'), true)
check('Andere IP bleibt frei', await authMod.isRateLimited('neu@b.de', '5.6.7.8'), false)
await exec(`update login_token set created_at = now() - interval '61 minutes' where ip = '1.2.3.4'`)
check('Aeltere IP-Links zaehlen nicht mehr', await authMod.isRateLimited('neu@b.de', '1.2.3.4'), false)
check('Erste IP aus x-forwarded-for', authMod.clientIp('9.9.9.9, 10.0.0.1'), '9.9.9.9')
check('Ohne Kopfzeile keine IP', authMod.clientIp(null), null)

// --- Suchmaschinen ---------------------------------------------------------

const idx = await import('../src/lib/indexing.ts')
check('Ohne ALLOW_INDEXING gesperrt', idx.indexingAllowed(undefined), false)
check('Leer bleibt gesperrt', idx.indexingAllowed(''), false)
check('Anderer Wert bleibt gesperrt', idx.indexingAllowed('yes'), false)
check('ALLOW_INDEXING=true erlaubt', idx.indexingAllowed('true'), true)

// --- Rate-Limits (KONZEPT.md E3) -------------------------------------------

const lim = await import('../src/lib/limits.ts')
const spammer = { id: await makeUser('Spammer'), is_admin: false }
const boss = { id: await makeUser('Boss'), is_admin: true }
const insPlace = (uid: string) =>
  exec(
    `insert into place (name, lat, lon, source, features, created_by)
     values ('Spam', 51.1, 7.0, 'user', '{fussball}', $1)`,
    [uid],
  )

for (let i = 0; i < lim.LIMITS.place.max - 1; i++) await insPlace(spammer.id)
check('Vier Orte: noch frei', await lim.checkLimit(spammer, 'place'), null)
await insPlace(spammer.id)
check(
  'Fuenf Orte am Tag: Grenze erreicht',
  (await lim.checkLimit(spammer, 'place')) === lim.limitMessage('place'),
  true,
)
check('Andere Art bleibt frei', await lim.checkLimit(spammer, 'event'), null)
check('Anderes Konto bleibt frei', await lim.checkLimit({ id: anna, is_admin: false }, 'place'), null)
for (let i = 0; i < lim.LIMITS.place.max; i++) await insPlace(boss.id)
check('Admin ist ausgenommen', await lim.checkLimit(boss, 'place'), null)
await exec(`update place set created_at = now() - interval '25 hours' where created_by = $1`, [
  spammer.id,
])
check('Orte von gestern zaehlen nicht mehr', await lim.checkLimit(spammer, 'place'), null)

// --- Konto loeschen und Datenexport (DSGVO Art. 15, 17, 20) ---------------------

console.log('\nKonto loeschen und Export')

const acct = await import('../src/lib/account.ts')
const gone = await makeUser('Gone')
const goneMail = 'gone@test.local'
const stay = await makeUser('Stay')
const futureOwn = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, share_slug)
   values ($1, $2, 'Fußball', now() + interval '2 days', 'gone-future') returning id`,
  [place!.id, gone],
)
const pastOwn = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, share_slug)
   values ($1, $2, 'Fußball', now() - interval '2 days', 'gone-past') returning id`,
  [place!.id, gone],
)
await ev.joinEvent(futureOwn!.id, gone, null)
await ev.joinEvent(futureOwn!.id, stay, null)
// Fremder Termin mit Warteliste: Goners Platz muss nachrutschen
const otherEv = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, max_participants, share_slug)
   values ($1, $2, 'Fußball', now() + interval '3 days', 1, 'stay-other') returning id`,
  [place!.id, stay],
)
await ev.joinEvent(otherEv!.id, gone, null)
await ev.joinEvent(otherEv!.id, stay, null)
await exec(`insert into comment (event_id, user_id, body) values ($1, $2, 'Bin dabei')`, [
  futureOwn!.id,
  gone,
])
await exec(`insert into subscription (user_id, place_id) values ($1, $2)`, [gone, place!.id])
await exec(`insert into user_follow (follower_id, followed_id) values ($1, $2), ($2, $1)`, [gone, stay])
await exec(`insert into user_session (id, user_id, expires_at) values ('gone-s', $1, now() + interval '1 day')`, [gone])
await exec(`insert into login_token (token, email, expires_at) values ('gone-t', $1, now() + interval '1 day')`, [goneMail])
await exec(`insert into notification (user_id, kind, title) values ($1, 'x', 'Hallo')`, [gone])
await exec(`insert into outbox (to_email, subject, body) values ($1, 'Betreff', 'Text')`, [goneMail])
await exec(`insert into report (target_type, target_id, reporter_id, reason) values ('user', $1, $2, 'x')`, [gone, stay])

const exported = (await acct.exportUserData(gone)) as Record<string, unknown[]>
check('Export: Profil, Termine, Zusagen, Kommentare, Abos, Folgen, Posteingang',
  [
    Boolean(exported.profil),
    exported.angelegte_termine.length,
    exported.zusagen.length,
    exported.kommentare.length,
    exported.abos.length,
    exported.du_folgst.length,
    exported.benachrichtigungen.length >= 1,
  ],
  [true, 2, 2, 1, 1, 1, true],
)

const notifBefore = (await query<{ n: number }>(
  `select count(*)::int as n from notification where user_id = $1 and kind = 'cancelled'`, [stay]))[0]!.n

check('Konto wird geloescht', await acct.deleteAccount(gone), true)
check('Nutzer weg', await queryOne('select 1 from app_user where id = $1', [gone]), null)
check('Kuenftiger Termin ist abgesagt', (await queryOne<{ status: string }>('select status from event where id = $1', [futureOwn!.id]))!.status, 'cancelled')
check('Zugesagte erfahren davon', (await query<{ n: number }>(
  `select count(*)::int as n from notification where user_id = $1 and kind = 'cancelled'`, [stay]))[0]!.n, notifBefore + 1)
check('Vergangener Termin bleibt aktiv, ohne Ersteller', (await queryOne<{ status: string; creator_id: string | null }>('select status, creator_id from event where id = $1', [pastOwn!.id])), { status: 'active', creator_id: null })
check('Wartende rutschen nach', (await queryOne<{ status: string }>(`select status from rsvp where event_id = $1 and user_id = $2`, [otherEv!.id, stay]))!.status, 'in')
const thread = await ev.comments(futureOwn!.id)
check('Kommentar bleibt, als Gelöschtes Konto', [thread.length, thread[0]?.display_name, thread[0]?.user_id], [1, 'Gelöschtes Konto', null])
check('Sitzungen, Abos, Folgen weg', [
  (await query('select 1 from user_session where id = $1', ['gone-s'])).length,
  (await query('select 1 from subscription where user_id = $1', [gone])).length,
  (await query('select 1 from user_follow where follower_id = $1 or followed_id = $1', [gone])).length,
], [0, 0, 0])

// Keine Zeile in keiner Tabelle darf die Adresse noch enthalten
const textCols = await query<{ table_name: string; column_name: string; data_type: string }>(
  `select c.table_name, c.column_name, c.data_type
     from information_schema.columns c
     join information_schema.tables t on t.table_name = c.table_name and t.table_schema = c.table_schema
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'ARRAY', 'jsonb', 'character varying')`,
)
const leaks: string[] = []
for (const c of textCols) {
  const r = await query(
    `select 1 from "${c.table_name}" where "${c.column_name}"::text ilike $1 limit 1`,
    [`%${goneMail}%`],
  )
  if (r.length > 0) leaks.push(`${c.table_name}.${c.column_name}`)
}
check('Keine Zeile enthaelt mehr die E-Mail-Adresse', leaks, [])

// Zwei Personen mit gleichem Anzeigenamen: Loeschen der einen darf die
// Benachrichtigungen ueber die andere nicht beruehren.
const fan = await makeUser('Fan')
const twinA = (await queryOne<{ id: string }>(
  `insert into app_user (email, display_name) values ('twin-a@test.local', 'Zwilling') returning id`))!.id
const twinB = (await queryOne<{ id: string }>(
  `insert into app_user (email, display_name) values ('twin-b@test.local', 'Zwilling') returning id`))!.id
await exec(`insert into user_follow (follower_id, followed_id) values ($1, $2), ($1, $3)`, [fan, twinA, twinB])
for (const [tw, slug] of [[twinA, 'twin-a'], [twinB, 'twin-b']] as const) {
  const e = await queryOne<{ id: string }>(
    `insert into event (place_id, creator_id, activity, starts_at, share_slug, visibility)
     values ($1, $2, 'Fußball', now() + interval '4 days', $3, 'public') returning id`,
    [place!.id, tw, slug],
  )
  await fanout.fanOutNewEvent(e!.id)
  await fanout.fanOutJoin(e!.id, tw)
}
const twinCount = async (actor: string) => ({
  notif: (await query('select 1 from notification where user_id = $1 and actor_id = $2', [fan, actor])).length,
  mail: (await query('select 1 from outbox where actor_id = $1', [actor])).length,
})
check('Zwillinge: beide haben Benachrichtigungen und Mails ausgeloest',
  [(await twinCount(twinA)).notif > 0, (await twinCount(twinA)).mail > 0, (await twinCount(twinB)).notif > 0],
  [true, true, true])
const twinBBefore = await twinCount(twinB)
await acct.deleteAccount(twinA)
check('Zwillinge: Benachrichtigungen und Mails ueber die geloeschte Person weg',
  [(await query('select 1 from notification where actor_id = $1', [twinA])).length,
   (await query('select 1 from outbox where actor_id = $1', [twinA])).length], [0, 0])
check('Zwillinge: die ueber die andere bleiben stehen', await twinCount(twinB), twinBBefore)

// --- Rechtstexte ----------------------------------------------------------

const legal = await import('../src/lib/legal.ts')
const doc = legal.parseLegal('PLATZHALTER\n# Titel\nZeile eins\nZeile zwei\n\n- a\n- b\n')
check('Rechtstext: Platzhalter erkannt', doc.placeholder, true)
check('Rechtstext: Ueberschrift, Absatz, Liste', doc.blocks, [
  { kind: 'h', text: 'Titel' },
  { kind: 'p', text: 'Zeile eins Zeile zwei' },
  { kind: 'ul', items: ['a', 'b'] },
])
for (const n of ['impressum', 'datenschutz', 'nutzungsbedingungen'] as const) {
  check(`Rechtstext ${n} ist lesbar`, legal.loadLegal(n).blocks.length > 0, true)
}
check(
  'Nutzungsbedingungen nennen Mindestalter 16',
  JSON.stringify(legal.loadLegal('nutzungsbedingungen')).includes('ab 16 Jahren'),
  true,
)

// --- API v1 ---------------------------------------------------------------

console.log('\nAPI v1')

const api = await import('../src/lib/api-v1.ts')
check('bbox: gueltiger Ausschnitt', api.parseBBox('6.9,51.1,7.1,51.2').ok, true)
check('bbox: fehlt', api.parseBBox(null).ok, false)
check('bbox: keine Zahl', api.parseBBox('a,b,c,d').ok, false)
check('bbox: leere Teile', api.parseBBox(',,,').ok, false)
const big = api.parseBBox('5,47,15,55')
check('bbox: ganz Deutschland ist zu gross', !big.ok && big.message.includes('näher'), true)
check('Zeit ohne Millisekunden', api.isoDate(new Date('2026-09-12T16:30:00.123Z')), '2026-09-12T16:30:00Z')
const summary = await api.eventSummary((await ev.getEvent(eventId))!)
check('Termin-Kurzform: Status und Zusagen', [summary.status, summary.going], [
  'cancelled',
  (await ev.counts(eventId)).going,
])

// --- Anmeldung per Code (App) ---------------------------------------------

console.log('\nAnmeldung per Code')

await exec('delete from login_token')
const codeMail = 'neu-in-der-app@test.local'
const issued = await authMod.createLoginToken(codeMail, null)
check('Code hat sechs Ziffern', /^\d{6}$/.test(issued!.code), true)
check('Code steht nur als Hash in der Datenbank', (await queryOne<{ n: number }>('select count(*)::int as n from login_token where code_hash = $1', [issued!.code]))!.n, 0)
const wrongCode = issued!.code === '000000' ? '111111' : '000000'
const r1 = await authMod.redeemLoginCode(codeMail, wrongCode)
check('Falscher Code', r1.ok ? 'ok' : r1.error, 'Der Code stimmt nicht.')
check('Kein Code mit Buchstaben', (await authMod.redeemLoginCode(codeMail, 'abcdef')).ok, false)
const r2 = await authMod.redeemLoginCode(codeMail, ` ${issued!.code.slice(0, 3)} ${issued!.code.slice(3)} `)
check('Richtiger Code, auch mit Leerzeichen', r2.ok, true)
check('Neues Konto heisst wie der Teil vor dem @', r2.ok ? [r2.created, r2.user.display_name] : null, [true, 'neu-in-der-app'])
const appToken = r2.ok ? r2.token : ''
check('Token gehoert zum Konto', (await authMod.userFromToken(appToken))?.email, codeMail)
check('Code gilt nur einmal', (await authMod.redeemLoginCode(codeMail, issued!.code)).ok, false)
check('Bearer wird gelesen', authMod.bearerToken('Bearer abc.def_1'), 'abc.def_1')
check('Anderes Schema zaehlt nicht', authMod.bearerToken('Basic abc'), null)

const again = await authMod.createLoginToken(codeMail, null)
const r3 = await authMod.redeemLoginCode(codeMail, again!.code)
check('Zweite Anmeldung: kein neues Konto', r3.ok ? r3.created : null, false)

// Fuenf Fehlversuche, danach hilft auch der richtige Code nicht mehr
await exec('delete from login_token')
const locked = await authMod.createLoginToken('sperre@test.local', null)
const bad = locked!.code === '000000' ? '111111' : '000000'
let lastError = ''
for (let i = 0; i < authMod.CODE_MAX_ATTEMPTS; i++) {
  const r = await authMod.redeemLoginCode('sperre@test.local', bad)
  lastError = r.ok ? '' : r.error
}
check('Fuenfter Fehlversuch sperrt', lastError.includes('Zu viele Fehlversuche'), true)
check('Danach hilft der richtige Code nicht', (await authMod.redeemLoginCode('sperre@test.local', locked!.code)).ok, false)

// Abgelaufen: der Code gilt 10 Minuten, auch wenn der Link 30 gilt
const late = await authMod.createLoginToken('spaet@test.local', null)
await exec(`update login_token set created_at = now() - interval '11 minutes' where email = 'spaet@test.local'`)
const r4 = await authMod.redeemLoginCode('spaet@test.local', late!.code)
check('Code nach 11 Minuten abgelaufen', r4.ok ? 'ok' : r4.error.includes('gilt nicht mehr'), true)

// Nur der letzte Code zaehlt
const first = await authMod.createLoginToken('zwei@test.local', null)
await exec(`update login_token set created_at = now() - interval '1 minute' where email = 'zwei@test.local'`)
const second = await authMod.createLoginToken('zwei@test.local', null)
check('Aelterer Code gilt nicht mehr, wenn ein neuer da ist', first!.code === second!.code || !(await authMod.redeemLoginCode('zwei@test.local', first!.code)).ok, true)
check('Neuer Code gilt', (await authMod.redeemLoginCode('zwei@test.local', second!.code)).ok, true)

check('Unbekannte Adresse: gleiche Antwort wie abgelaufen', (await authMod.redeemLoginCode('nie@test.local', '123456')).ok, false)
await authMod.deleteSession(appToken)
check('Nach dem Abmelden gilt der Token nicht mehr', await authMod.userFromToken(appToken), null)
check('Name zu kurz', authMod.displayNameError('A'), 'Bitte gib einen Namen mit mindestens zwei Zeichen an.')
check('Name passt', authMod.displayNameError('Anna'), null)

// --- Termine anlegen und aendern (Web und App gemeinsam) ---------------------

console.log('\nTermine anlegen und aendern')

const ew = await import('../src/lib/event-write.ts')
const annaU = { id: anna, is_admin: false }
const benU = { id: ben, is_admin: false }
const inTwoDays = new Date(Date.now() + 2 * 86_400_000)
const base = {
  activity: 'Volleyball',
  starts_at: inTwoDays.toISOString(),
  duration_min: 60,
  max_participants: 2,
}

const past = ew.parseEventInput({ ...base, starts_at: new Date(Date.now() - 3_600_000).toISOString() })
check('Vergangenheit: Fehler am Feld starts_at', past.ok ? null : [past.field, past.error], ['starts_at', 'Der Zeitpunkt liegt in der Vergangenheit.'])
const minMax = ew.parseEventInput({ ...base, min_participants: 5, max_participants: 3 })
check('Wunschzahl ueber Hoechstzahl: Fehler am Feld', minMax.ok ? null : minMax.field, 'min_participants')
const tooShort = ew.parseEventInput({ ...base, duration_min: 5 })
check('Zu kurz: deutsche Meldung am Feld', tooShort.ok ? null : [tooShort.field, tooShort.error], ['duration_min', 'Ein Termin dauert mindestens 15 Minuten.'])
const noActivity = ew.parseEventInput({ ...base, activity: '' })
check('Ohne Aktivitaet', noActivity.ok ? null : noActivity.field, 'activity')
check('Formularwerte als Strings gehen', ew.parseEventInput({ ...base, duration_min: '90', max_participants: '' }).ok, true)
const fromJson = ew.parseEventInput({ ...base, max_participants: null, title: null })
check('JSON mit null: freiwillige Felder leer', fromJson.ok ? [fromJson.data.max_participants, fromJson.data.title] : null, [null, null])

check('Unbekannter Ort', await ew.createEvent(annaU, '00000000-0000-4000-8000-000000000000', base, false), { ok: false, error: 'Diesen Ort gibt es nicht mehr.', field: 'place_id' })
check('Gleicher ungueltiger Termin scheitert ueber createEvent mit derselben Meldung', await ew.createEvent(annaU, place!.id, { ...base, duration_min: 5 }, false), { ok: false, error: 'Ein Termin dauert mindestens 15 Minuten.', field: 'duration_min' })

const made = await ew.createEvent(annaU, place!.id, base, false)
check('Anlegen klappt', made.ok, true)
const madeId = made.ok ? made.id : ''
check('Wer anlegt, ist dabei', (await ev.myRsvp(madeId, anna))?.status, 'in')
const clash = await ew.createEvent(benU, place!.id, { ...base, starts_at: new Date(inTwoDays.getTime() + 30 * 60_000).toISOString() }, false)
check('Ueberschneidung: Konflikt statt Anlegen', 'conflicts' in clash ? clash.conflicts.map((c) => c.id) : null, [madeId])
const forced = await ew.createEvent(benU, place!.id, { ...base, starts_at: new Date(inTwoDays.getTime() + 30 * 60_000).toISOString() }, true)
check('Mit force trotzdem angelegt', forced.ok, true)

// Zusagen ueber dieselbe Logik wie die App: Hoechstzahl 2
check('Ben sagt zu', await ev.joinEvent(madeId, ben, null), 'in')
check('Cem landet auf der Warteliste', await ev.joinEvent(madeId, cem, null), 'waiting')
const detailCem = await api.eventDetail((await ev.getEvent(madeId))!, (await authMod.userFromToken((await (async () => { const t = await authMod.createLoginToken('cem@test.local', null); const r = await authMod.redeemLoginCode('cem@test.local', t!.code); return r.ok ? r.token : '' })())))!)
check('API: Cem sieht, dass er wartet', [detailCem.my_status, detailCem.can_edit, detailCem.waiting], ['waiting', false, 1])
check('API: Namen der Teilnehmenden', (detailCem.participants as { name: string }[]).map((p) => p.name), ['Anna', 'Ben', 'Cem'])
const anon = await api.eventDetail((await ev.getEvent(madeId))!, null)
check('API ohne Anmeldung: keine Namen', [anon.signed_in, anon.participants.length, anon.my_status], [false, 0, null])

check('Ben darf Annas Termin nicht aendern', await ew.updateEvent(benU, madeId, { duration_min: 90 }), { ok: false, error: 'Nur wer den Termin angelegt hat, kann ihn ändern.', status: 403 })
const below = await ew.updateEvent(annaU, madeId, { max_participants: 1 })
check('Hoechstzahl unter Zusagen geht nicht', below.ok ? null : below.field, 'max_participants')
await exec('delete from notification')
const later = new Date(inTwoDays.getTime() + 3_600_000)
check('Anna verschiebt und erhoeht auf 3', await ew.updateEvent(annaU, madeId, { starts_at: later.toISOString(), max_participants: 3 }), { ok: true })
check('Warteliste rueckt nach', (await ev.myRsvp(madeId, cem))?.status, 'in')
const changedFor = await query<{ user_id: string }>(`select user_id from notification where kind = 'changed' order by user_id`)
check('Neue Zeit: Ben und Cem erfahren es, Anna nicht', changedFor.map((r) => r.user_id).sort(), [ben, cem].sort())
const kept = (await ev.getEvent(madeId))!
check('Nicht angegebene Felder bleiben', [kept.activity, kept.duration_min, kept.visibility], ['Volleyball', 60, 'public'])
check('Titel leeren mit null', await ew.updateEvent(annaU, madeId, { title: null }), { ok: true })

const mine = await ev.myEvents(cem)
check('Meine Termine: Cem sieht den Termin', mine.map((e) => [e.id, e.my_status]).find((x) => x[0] === madeId), [madeId, 'in'])
await ev.leaveEvent(madeId, cem)
check('Nach dem Absagen nicht mehr in Meine Termine', (await ev.myEvents(cem)).some((e) => e.id === madeId), false)
check('Angelegte stehen auch ohne Zusage drin', (await ev.myEvents(anna)).some((e) => e.id === madeId), true)

const old = await queryOne<{ id: string }>(
  `insert into event (place_id, creator_id, activity, starts_at, duration_min, share_slug)
   values ($1, $2, 'Fußball', now() - interval '5 hours', 60, 'vorbei-1') returning id`,
  [place!.id, anna],
)
let pastJoin = ''
try { await ev.joinEvent(old!.id, ben, null) } catch (e) { pastJoin = (e as Error).message }
check('Vorbei: keine Zusage mehr', pastJoin, 'Dieser Termin ist schon vorbei.')
check('Vorbei: nicht mehr aendern', await ew.updateEvent(annaU, old!.id, { duration_min: 90 }), { ok: false, error: 'Dieser Termin ist schon vorbei.' })

// --- Melden und Aktivitaeten ------------------------------------------------

console.log('\nMelden und Aktivitaeten')

const rep = await import('../src/lib/reports.ts')
check('Melden ohne Grund', await rep.createReport(null, 'event', madeId, '  '), { ok: false, error: 'Bitte schreib kurz, was nicht stimmt.', status: 400 })
check('Melden unbekannter Art', (await rep.createReport(null, 'kuchen', madeId, 'x')).ok, false)
check('Melden ohne Konto geht', await rep.createReport(null, 'event', madeId, 'Beleidigender Titel'), { ok: true })
check('Meldung steht in der Tabelle', (await queryOne<{ n: number }>(`select count(*)::int as n from report where target_id = $1`, [madeId]))!.n, 1)
const actMod = await import('../src/lib/activities.ts')
check('Bolzplatz schlaegt Fussball vor', actMod.activitiesForFeatures(['fussball']).map((a) => a.key).includes('fussball'), true)
check('Ohne Ausstattung kein Vorschlag', actMod.activitiesForFeatures([]).length, 0)

// --- Gegenden und In deiner Naehe (KONZEPT.md E19) ---------------------------

console.log('\nGegenden')

const ar = await import('../src/lib/areas.ts')
const home = { label: 'Zuhause', lat: 51.166, lon: 7.0075, radius_km: 5, sports: [] as string[] }
const parsedAreas = ar.parseAreas([{ ...home, lat: 51.16649, lon: 7.00751 }])
check('Punkt wird auf etwa 1 km gerundet', parsedAreas.ok ? [parsedAreas.areas[0]!.lat, parsedAreas.areas[0]!.lon] : null, [51.17, 7.01])
check('Umkreis ueber 50 km geht nicht', ar.parseAreas([{ ...home, radius_km: 80 }]).ok, false)
check('Kein Array', ar.parseAreas('x').ok, false)
check('Hoechstens fuenf Gegenden', ar.parseAreas(Array(6).fill(home)).ok, false)
const someSports = ar.parseAreas([{ ...home, sports: ['fussball', 'quatsch', 'fussball', 'tennis'] }])
check('Nur bestimmte Sportarten, unbekannte fallen weg', someSports.ok ? someSports.areas[0]!.sports : null, ['fussball', 'tennis'])
check('Ohne Angabe: alle Sportarten', parsedAreas.ok ? parsedAreas.areas[0]!.sports : null, [])
check('Ohne Namen heisst es Gegend', (ar.parseAreas([{ ...home, label: ' ' }]) as { areas: { label: string }[] }).areas[0]!.label, 'Gegend')

const h = parsedAreas.ok ? parsedAreas.areas[0]! : (home as never)
const onlyBall = someSports.ok ? { ...someSports.areas[0]!, lat: h.lat, lon: h.lon } : (home as never)
const near = { lat: 51.18, lon: 7.02, activityKey: null }
const tenKm = { lat: 51.26, lon: 7.02, activityKey: 'fussball' }
check('Etwa 2 km entfernt: im Umkreis', ar.distanceIfInArea(h, near) !== null, true)
check('Etwa 10 km: ausserhalb, auch Fussball', ar.distanceIfInArea(h, tenKm), null)
check('Nur Fussball und Tennis: Fussball in der Naehe drin', ar.distanceIfInArea(onlyBall, { ...near, activityKey: 'fussball' }) !== null, true)
check('Nur Fussball und Tennis: Yoga fehlt', ar.distanceIfInArea(onlyBall, { ...near, activityKey: 'yoga' }), null)
check('Nur Fussball und Tennis: unbekannte Aktivitaet fehlt', ar.distanceIfInArea(onlyBall, near), null)
check('Entfernung Ohligs - Koeln ungefaehr 26 km', Math.round(ar.distanceM(51.166, 7.0075, 50.94, 6.96) / 1000), 25)

// Termine: einer am Bolzplatz (Teststrasse), einer 30 km weit weg
const far = await queryOne<{ id: string }>(
  `insert into place (name, lat, lon, source, features) values ('Weit weg', 51.43, 7.0, 'osm', '{fussball}') returning id`,
)
const farEvent = await ew.createEvent(annaU, far!.id, { ...base, activity: 'Fußball', starts_at: new Date(Date.now() + 4 * 86_400_000).toISOString() }, true)
const nearEvent = await ew.createEvent(annaU, place!.id, { ...base, activity: 'Tischtennis', starts_at: new Date(Date.now() + 4 * 86_400_000).toISOString() }, true)
const nearIds = (await ar.eventsInAreas([h])).map((e) => e.id)
check('In deiner Naehe: Termin am Bolzplatz', nearEvent.ok && nearIds.includes(nearEvent.id), true)
check('In deiner Naehe: 30 km weit weg fehlt', farEvent.ok && !nearIds.includes(farEvent.id), true)
check('Nur Fussball: Tischtennis am Bolzplatz fehlt', nearEvent.ok && (await ar.eventsInAreas([{ ...h, sports: ['fussball'] }])).some((e) => e.id === nearEvent.id), false)
const withDistance = (await ar.eventsInAreas([h])).find((e) => nearEvent.ok && e.id === nearEvent.id)
check('Entfernung steht dabei', typeof withDistance?.distance_m, 'number')

await exec(`insert into subscription (user_id, lat, lon, radius_m) values ($1, 51.2, 7.1, 3000)`, [ben])
const webSubs = (await queryOne<{ n: number }>(`select count(*)::int as n from subscription where user_id = $1`, [ben]))!.n
await ar.saveAppAreas(ben, [h, { ...h, label: 'Arbeit', lat: 51.2, lon: 7.05, sports: ['fussball'] }])
check('Gegenden zurueck in ihrer Form', await ar.loadAppAreas(ben), [h, { ...h, label: 'Arbeit', lat: 51.2, lon: 7.05, sports: ['fussball'] }])
// Altes Format mit zweitem Abo fuer Lieblingssportarten: das zweite faellt weg
await exec(`insert into subscription (user_id, lat, lon, radius_m, activities, label, origin) values ($1, $2, $3, 20000, '{fussball}', 'Zuhause', 'app')`, [ben, h.lat, h.lon])
check('Alte Lieblingssportarten fallen beim Lesen weg', (await ar.loadAppAreas(ben)).map((a) => [a.label, a.radius_km, a.sports]), [['Zuhause', 5, []], ['Arbeit', 5, ['fussball']]])
await ar.saveAppAreas(ben, [])
check('Leere Liste: App-Abos weg, Web-Abos bleiben', (await query<{ origin: string }>('select origin from subscription where user_id = $1', [ben])).map((r) => r.origin), Array(webSubs).fill('web'))
await ar.saveAppAreas(cem, [h])
await exec('delete from notification')
const newNear = await ew.createEvent(annaU, place!.id, { ...base, activity: 'Tischtennis', starts_at: new Date(Date.now() + 6 * 86_400_000).toISOString() }, true)
check('Neuer Termin in der Gegend: Cem bekommt eine Nachricht', newNear.ok && (await query<{ user_id: string }>(`select user_id from notification where kind = 'new_event'`)).some((r) => r.user_id === cem), true)

// --- Serientermine (KONZEPT.md E13) ---------------------------------------

console.log('\nSerientermine')

const se = await import('../src/lib/series.ts')
const tz = 'Europe/Berlin'
// Zeitumstellung: 20.10. 18:00 Sommerzeit (16:00Z), eine Woche spaeter 18:00 Winterzeit (17:00Z)
const dst = { first_starts_at: new Date('2026-10-20T16:00:00Z'), interval_weeks: 1, time_zone: tz }
check('Gleiche Uhrzeit ueber die Zeitumstellung', se.occurrence(dst, 1)?.toISOString(), '2026-10-27T17:00:00.000Z')
check('Alle zwei Wochen', se.occurrence({ ...dst, interval_weeks: 2 }, 1)?.toISOString(), '2026-11-03T17:00:00.000Z')
check('Beschreibung', se.seriesLabel(dst), 'Jeden Dienstag um 18:00')
check('Beschreibung alle zwei Wochen', se.seriesLabel({ ...dst, interval_weeks: 2 }), 'Jeden zweiten Dienstag um 18:00')

// Mehrere Wochentage: Montag und Mittwoch, der erste Termin ist Mittwoch, 21.10.
const monWed = { first_starts_at: new Date('2026-10-21T16:00:00Z'), interval_weeks: 1, time_zone: tz, weekdays: [1, 3] }
check('Montag und Mittwoch: Reihenfolge ueber die Zeitumstellung',
  [0, 1, 2, 3].map((k) => se.occurrence(monWed, k)?.toISOString()),
  ['2026-10-21T16:00:00.000Z', '2026-10-26T17:00:00.000Z', '2026-10-28T17:00:00.000Z', '2026-11-02T17:00:00.000Z'])
check('Montag und Mittwoch alle zwei Wochen',
  [0, 1, 2].map((k) => se.occurrence({ ...monWed, interval_weeks: 2 }, k)?.toISOString()),
  ['2026-10-21T16:00:00.000Z', '2026-11-02T17:00:00.000Z', '2026-11-04T17:00:00.000Z'])
check('Beschreibung mehrere Tage', se.seriesLabel(monWed), 'Jeden Montag und Mittwoch um 18:00')
check('Beschreibung mehrere Tage alle zwei Wochen', se.seriesLabel({ ...monWed, interval_weeks: 2 }), 'Alle zwei Wochen Montag und Mittwoch um 18:00')
check('Beschreibung drei Tage', se.seriesDaysLabel({ ...monWed, weekdays: [1, 3, 5] }), 'Jeden Montag, Mittwoch und Freitag')
check('Beschreibung jeden Tag', se.seriesDaysLabel({ ...monWed, weekdays: [1, 2, 3, 4, 5, 6, 7] }), 'Jeden Tag')
check('Tag des ersten Termins ist immer dabei', se.seriesDays({ ...monWed, weekdays: [1] }), [1, 3])
const wednesday = new Date('2026-10-21T16:00:00Z')
check('Wochentage: erster Tag fehlt', se.parseWeekdays([1, 2], wednesday).ok, false)
check('Wochentage: nur der eine Tag', se.parseWeekdays([3], wednesday), { ok: true, weekdays: null })
check('Wochentage: sortiert, doppelt raus', se.parseWeekdays([5, 3, 3], wednesday), { ok: true, weekdays: [3, 5] })
check('Wochentage: Unsinn', [se.parseWeekdays('Mo', wednesday).ok, se.parseWeekdays([0, 3], wednesday).ok, se.parseWeekdays([], wednesday).ok], [false, false, false])

// Wiederholen wie im Kalender
const cal = (first: string, extra: Record<string, unknown>) =>
  ({ first_starts_at: new Date(first), interval_weeks: 1, time_zone: tz, ...extra }) as Parameters<typeof se.occurrence>[0]
check('Alle 3 Tage', se.occurrence(cal('2026-11-17T17:00:00Z', { freq: 'daily', every: 3 }), 1)?.toISOString(), '2026-11-20T17:00:00.000Z')
check('Alle 3 Wochen, ueber die Zeitumstellung', se.occurrence(cal('2026-10-20T16:00:00Z', { freq: 'weekly', every: 3 }), 1)?.toISOString(), '2026-11-10T17:00:00.000Z')
const on31 = cal('2026-10-31T17:00:00Z', { freq: 'monthly', month_rule: 'day' })
check('Jeden Monat am 31.: November faellt aus, Dezember nicht', [se.occurrence(on31, 1), se.occurrence(on31, 2)?.toISOString()], [null, '2026-12-31T17:00:00.000Z'])
const firstSat = cal('2026-11-07T09:00:00Z', { freq: 'monthly', month_rule: 'nth' })
check('Jeden ersten Samstag im Monat', [1, 2].map((k) => se.occurrence(firstSat, k)?.toISOString()), ['2026-12-05T09:00:00.000Z', '2027-01-02T09:00:00.000Z'])
const lastSat = cal('2026-11-28T09:00:00Z', { freq: 'monthly', month_rule: 'last' })
check('Jeden letzten Samstag im Monat', se.occurrence(lastSat, 1)?.toISOString(), '2026-12-26T09:00:00.000Z')
check('Jedes Jahr', se.occurrence(cal('2026-11-07T09:00:00Z', { freq: 'yearly' }), 1)?.toISOString(), '2027-11-07T09:00:00.000Z')
check('Beschriftungen wie im Kalender', [
  se.seriesDaysLabel(cal('2026-11-17T17:00:00Z', { freq: 'daily', every: 3 })),
  se.seriesDaysLabel(cal('2026-10-20T16:00:00Z', { freq: 'weekly', every: 3 })),
  se.seriesDaysLabel(on31),
  se.seriesDaysLabel(firstSat),
  se.seriesDaysLabel(lastSat),
  se.seriesDaysLabel(cal('2026-11-07T09:00:00Z', { freq: 'monthly', month_rule: 'nth', every: 2 })),
  se.seriesDaysLabel(cal('2026-11-07T09:00:00Z', { freq: 'yearly' })),
  se.seriesLabel({ ...dst, until_date: '2027-03-31' }),
], ['Alle 3 Tage', 'Alle 3 Wochen am Dienstag', 'Jeden Monat am 31.', 'Jeden ersten Samstag im Monat',
  'Jeden letzten Samstag im Monat', 'Alle 2 Monate am ersten Samstag', 'Jedes Jahr am 7. November',
  'Jeden Dienstag um 18:00, bis 31. März 2027'])
const sat7 = new Date('2026-11-07T09:00:00Z')
check('Regel: erster Samstag passt', se.parseRecurrence({ freq: 'monthly', month_rule: 'nth' }, sat7),
  { ok: true, recurrence: { freq: 'monthly', every: 1, weekdays: null, month_rule: 'nth', until_date: null } })
check('Regel: 7. ist nicht der letzte Samstag', se.parseRecurrence({ freq: 'monthly', month_rule: 'last' }, sat7).ok, false)
check('Regel: fuenfter Samstag geht nicht', se.parseRecurrence({ freq: 'monthly', month_rule: 'nth' }, new Date('2026-10-31T09:00:00Z')).ok, false)
check('Regel: alle 13 Wochen zu viel', se.parseRecurrence({ freq: 'weekly', every: 13 }, sat7).ok, false)
check('Regel: Ende vor dem Anfang', se.parseRecurrence({ freq: 'daily', until: '2026-11-01' }, sat7).ok, false)
check('Regel: Unsinn', [se.parseRecurrence(null, sat7).ok, se.parseRecurrence({ freq: 'hourly' }, sat7).ok], [false, false])

const seriesStart = new Date(Date.now() + 2 * 86_400_000)
seriesStart.setUTCSeconds(0, 0)
const madeSeries = await ew.createEvent(annaU, place!.id, { ...base, activity: 'Basketball', starts_at: seriesStart.toISOString() }, true, { freq: 'weekly' })
check('Serie angelegt', madeSeries.ok, true)
const firstEv = (await ev.getEvent(madeSeries.ok ? madeSeries.id : ''))!
const sid = firstEv.series_id!
const seriesEvents = async () =>
  query<{ id: string; series_index: number; starts_at: Date; status: string }>(
    'select id, series_index, starts_at, status from event where series_id = $1 order by series_index', [sid])
check('Zwei Termine im Voraus', (await seriesEvents()).map((e) => e.series_index), [0, 1])
check('Aushang: feste Adresse fuehrt zum ersten Termin', await se.seriesTarget(sid), `/events/${firstEv.id}`)
const secondOcc = (await seriesEvents())[1]!
check('Zweiter Termin eine Woche spaeter, gleiche Uhrzeit', new Date(secondOcc.starts_at).getTime() - seriesStart.getTime() < 8 * 86_400_000 && new Date(secondOcc.starts_at).getTime() - seriesStart.getTime() > 6 * 86_400_000, true)
check('Anna ist auch beim zweiten Termin dabei', (await ev.myRsvp(secondOcc.id, anna))?.status, 'in')
check('Erneutes Auffrischen erzeugt nichts doppelt', await se.ensureUpcoming(sid), 0)
check('Erzeugte Termine zaehlen nicht zur Tagesgrenze', (await queryOne<{ n: number }>(`select count(*)::int as n from event where series_id = $1 and coalesce(series_index, 0) = 0`, [sid]))!.n, 1)

// Ein einzelner abgesagter Termin entsteht nicht neu
await ev.cancelEvent(secondOcc.id, 'Halle zu')
check('Einzeln abgesagt bleibt abgesagt', await se.ensureUpcoming(sid), 0)

// Einen Tag nach dem ersten Termin: der dritte entsteht
const dayAfterFirst = new Date(seriesStart.getTime() + 86_400_000)
check('Nach dem ersten Termin entsteht der naechste', await se.ensureUpcoming(sid, dayAfterFirst), 1)
check('Index zaehlt weiter', (await seriesEvents()).map((e) => e.series_index), [0, 1, 2])
check('Aushang: nach dem ersten Termin zum naechsten, Abgesagter wird uebersprungen',
  await se.seriesTarget(sid, dayAfterFirst), `/events/${(await seriesEvents())[2]!.id}`)

// Selbstpause: zwei vergangene Termine nur mit Anna
await exec(`update event set status = 'active' where id = $1`, [secondOcc.id])
const afterThree = new Date(seriesStart.getTime() + 16 * 86_400_000)
await exec('delete from notification')
await se.ensureUpcoming(sid, afterThree)
check('Zwei Termine ohne Zusagen: Serie pausiert', (await se.getSeries(sid))!.status, 'paused')
check('Anna bekommt Bescheid', (await query<{ kind: string }>(`select kind from notification where user_id = $1`, [anna])).map((r) => r.kind), ['series_paused'])
check('Pausierte Serie erzeugt nichts', await se.ensureUpcoming(sid, afterThree), 0)
await se.resumeSeries(sid)
check('Wieder gestartet', (await se.getSeries(sid))!.status, 'active')
check('Nach dem Neustart keine sofortige Pause', await se.ensureUpcoming(sid), 0)

// Serie beenden: kuenftige Termine abgesagt, Zugesagte benachrichtigt
const upcomingOfSeries = (await seriesEvents()).filter((e) => new Date(e.starts_at) > new Date() && e.status === 'active')
if (upcomingOfSeries[0]) await ev.joinEvent(upcomingOfSeries[0].id, ben, null)
await exec('delete from notification')
await se.endSeries(sid)
check('Beendet', (await se.getSeries(sid))!.status, 'ended')
check('Kuenftige Termine abgesagt', (await seriesEvents()).filter((e) => new Date(e.starts_at) > new Date()).every((e) => e.status === 'cancelled'), true)
check('Ben erfaehrt es', (await query<{ user_id: string }>(`select user_id from notification where kind = 'cancelled'`)).some((r) => r.user_id === ben), true)
check('Beendete Serie erzeugt nichts', await se.ensureUpcoming(sid, new Date(Date.now() + 30 * 86_400_000)), 0)
const info = await se.seriesInfo(sid)

// Serie an drei Tagen hintereinander: eine Woche im Voraus, also drei Termine
const ella = await makeUser('Ella')
const ellaU = { id: ella, is_admin: false }
const threeStart = new Date(Date.now() + 2 * 86_400_000)
threeStart.setUTCSeconds(0, 0)
const wd0 = se.isoWeekday(threeStart, tz)
const threeDays = [wd0, (wd0 % 7) + 1, ((wd0 + 1) % 7) + 1]
check('Anlegen: erster Tag fehlt in den Wochentagen',
  await ew.createEvent(ellaU, place!.id, { ...base, activity: 'Laufen', starts_at: threeStart.toISOString() }, true, { freq: 'weekly', weekdays: [(wd0 % 7) + 1] }),
  { ok: false, error: 'Der Wochentag des ersten Termins muss dabei sein.', field: 'recurrence' })
const three = await ew.createEvent(ellaU, place!.id, { ...base, activity: 'Laufen', starts_at: threeStart.toISOString() }, true, { freq: 'weekly', weekdays: threeDays })
check('Serie an drei Tagen angelegt', three.ok, true)
const threeSid = (await ev.getEvent(three.ok ? three.id : ''))!.series_id!
const threeEvents = await query<{ starts_at: Date }>('select starts_at from event where series_id = $1 order by series_index', [threeSid])
check('Drei Tage: drei Termine an drei Tagen hintereinander',
  threeEvents.map((e) => Math.round((new Date(e.starts_at).getTime() - threeStart.getTime()) / 86_400_000)), [0, 1, 2])
const threeInfo = await se.seriesInfo(threeSid)
check('Info fuer die App: Wochentage', [threeInfo?.weekdays.length, threeInfo?.days_label.startsWith('Jeden ')], [3, true])
await se.endSeries(threeSid)

// Taeglich mit Ende am Tag danach: zwei Termine, dann nichts mehr
const dailyStart = new Date(Date.now() + 3 * 86_400_000)
dailyStart.setUTCSeconds(0, 0)
const endDay = new Date(dailyStart.getTime() + 86_400_000).toLocaleDateString('sv-SE', { timeZone: tz })
const daily = await ew.createEvent(ellaU, place!.id, { ...base, activity: 'Laufen', starts_at: dailyStart.toISOString() }, true, { freq: 'daily', until: endDay })
check('Taeglich mit Ende angelegt', daily.ok, true)
const dailySid = (await ev.getEvent(daily.ok ? daily.id : ''))!.series_id!
check('Mit Ende: nach dem letzten Tag entsteht nichts', await se.ensureUpcoming(dailySid, new Date(dailyStart.getTime() + 5 * 86_400_000)), 0)
check('Mit Ende: genau zwei Termine', (await queryOne<{ n: number }>('select count(*)::int as n from event where series_id = $1', [dailySid]))!.n, 2)
check('Info: Ende und Rhythmus', [(await se.seriesInfo(dailySid))?.freq, (await se.seriesInfo(dailySid))?.until], ['daily', endDay])
await se.endSeries(dailySid)

// Monatlich am n-ten Wochentag: zweiter Termin vier oder fuenf Wochen spaeter, gleicher Wochentag
const monthlyStart = new Date(Date.now() + 2 * 86_400_000)
monthlyStart.setUTCSeconds(0, 0)
const monthlyRule = Number(monthlyStart.toLocaleDateString('de-DE', { timeZone: tz, day: 'numeric' })) > 28 ? 'last' : 'nth'
const monthly = await ew.createEvent(ellaU, place!.id, { ...base, activity: 'Laufen', starts_at: monthlyStart.toISOString() }, true, { freq: 'monthly', month_rule: monthlyRule })
check('Monatlich angelegt', monthly.ok, true)
const monthlySid = (await ev.getEvent(monthly.ok ? monthly.id : ''))!.series_id!
const monthlyEvents = await query<{ starts_at: Date }>('select starts_at from event where series_id = $1 order by series_index', [monthlySid])
const gapDays = Math.round((new Date(monthlyEvents[1]!.starts_at).getTime() - monthlyStart.getTime()) / 86_400_000)
check('Monatlich: 4 oder 5 Wochen spaeter, gleicher Wochentag', [28, 35].includes(gapDays), true)
await se.endSeries(monthlySid)
check('Info fuer die App', [info?.status, info?.interval_weeks, info?.label.startsWith('Jeden '), info?.share_path], ['ended', 1, true, `/serie/${sid}`])
const endedTarget = await se.seriesTarget(sid)
check('Aushang einer beendeten Serie: letzter Termin, der sagt, was los ist',
  endedTarget, `/events/${(await seriesEvents()).at(-1)!.id}`)
check('Aushang: unbekannte Serie', await se.seriesTarget('00000000-0000-4000-8000-000000000000'), null)

// --- Treffpunkte, nur mit Link, Feedback (KONZEPT.md E20) -------------------

console.log('\nTreffpunkte')

const mia = await makeUser('Mia')
const miaU = { id: mia, is_admin: false }

check('Treffpunkt ohne Namen', (await ew.createMeetpoint(mia, { label: 'x', lat: 51.17, lon: 7.01 })).ok, false)
check('Treffpunkt ohne Ort', (await ew.createMeetpoint(mia, { label: 'Wiese' })).ok, false)
const mp = await ew.createMeetpoint(mia, { label: 'Wiese am Weiher', lat: 51.1712, lon: 7.0123 })
check('Treffpunkt angelegt, genauer Punkt bleibt', mp.ok ? (await queryOne<{ lat: number }>('select lat from place where id = $1', [mp.id]))!.lat : null, 51.1712)
const mpId = mp.ok ? mp.id : ''
const pl = await import('../src/lib/places.ts')
const mpEvent = await ew.createEvent(miaU, mpId, { ...base, activity: 'Frisbee', starts_at: new Date(Date.now() + 3 * 86_400_000).toISOString() }, true)
check('Termin am Treffpunkt', mpEvent.ok, true)
check('Karte aller Orte: Treffpunkt fehlt', (await pl.placesInBBox(7.0, 51.16, 7.03, 51.18)).some((p) => p.id === mpId), false)
check('Karte mit Terminen: Treffpunkt da', (await pl.placesInBBox(7.0, 51.16, 7.03, 51.18, [], 2000, [], true)).some((p) => p.id === mpId), true)
check('Suche findet den Treffpunkt nicht', (await pl.searchPlaces('Weiher')).length, 0)
check('In deiner Naehe: Termin am Treffpunkt', (await ar.eventsInAreas([h])).some((e) => mpEvent.ok && e.id === mpEvent.id), true)
const ranAt = async (minutesAgo: number, duration: number) =>
  (await queryOne<{ id: string }>(
    `insert into event (place_id, creator_id, activity, starts_at, duration_min, share_slug)
     values ($1, $2, 'Frisbee', now() - make_interval(mins => $3), $4, $5) returning id`,
    [mpId, mia, minutesAgo, duration, ev.newSlug()],
  ))!.id
const overEv = await ranAt(100, 60)
const runningEv = await ranAt(30, 90)
const feedIds = (await ar.eventsInAreas([h])).map((e) => e.id)
check('In deiner Naehe: vorbei fehlt, laufend bleibt', [feedIds.includes(overEv), feedIds.includes(runningEv)], [false, true])
await exec('delete from event where id = any($1)', [[overEv, runningEv]])
const mpDetail = await api.eventDetail((await ev.getEvent(mpEvent.ok ? mpEvent.id : ''))!, null)
check('API: Treffpunkt gekennzeichnet, Teilen ueber /events', [mpDetail.place.meetpoint, mpDetail.share_path.startsWith('/events/')], [true, true])
check('Treffpunkt zaehlt nicht als neuer Ort', await lim.checkLimit(miaU, 'place'), null)
const unused = await ew.createMeetpoint(mia, { label: 'Leer', lat: 51.2, lon: 7.0 })
await ew.deleteUnusedMeetpoint(unused.ok ? unused.id : '')
check('Unbenutzter Treffpunkt wird weggeraeumt', await queryOne('select id from place where id = $1', [unused.ok ? unused.id : '']), null)
await ew.deleteUnusedMeetpoint(mpId)
check('Benutzter Treffpunkt bleibt', (await queryOne('select id from place where id = $1', [mpId])) !== null, true)

const annasHome = await ew.createMeetpoint(mia, { label: 'Bei Anna', lat: 51.17, lon: 7.01 })
const privateEv = await ew.createEvent(miaU, annasHome.ok ? annasHome.id : '', { ...base, activity: 'Spieleabend', visibility: 'link', starts_at: new Date(Date.now() + 4 * 86_400_000).toISOString() }, true, { freq: 'weekly' })
check('Nur mit Link: nicht in deiner Naehe', (await ar.eventsInAreas([h])).some((e) => privateEv.ok && e.id === privateEv.id), false)
const privDetail = await api.eventDetail((await ev.getEvent(privateEv.ok ? privateEv.id : ''))!, null)
check('Nur mit Link: Teilen ueber /e/', privDetail.share_path.startsWith('/e/'), true)
const privSeries = (await ev.getEvent(privateEv.ok ? privateEv.id : ''))!.series_id
check('Serie nur mit Link erzeugt nur solche Termine', (await query<{ visibility: string }>('select visibility from event where series_id = $1', [privSeries])).map((r) => r.visibility), ['link', 'link'])
check('Aushang einer Serie nur mit Link fuehrt zum geheimen Link',
  await se.seriesTarget(privSeries!), `/e/${(await ev.getEvent(privateEv.ok ? privateEv.id : ''))!.share_slug}`)

// --- Gruppenchat und Folgen (KONZEPT.md E21) -------------------------------

console.log('\nGruppenchat')
const ch = await import('../src/lib/chat.ts')
const chatEv = (await ev.getEvent(mpEvent.ok ? mpEvent.id : ''))!
const chatOfEv = ch.chatOf(chatEv)
check('Ohne Zusage nicht in der Gruppe', await ch.isChatMember(chatEv, ben), false)
check('Ohne Zusage kein Schreiben', await ch.postMessage(chatEv, benU, 'Hallo'), { ok: false, error: 'Sag zu, um mitzuschreiben.', status: 403 })
await ev.joinEvent(chatEv.id, ben, null)
check('Mit Zusage in der Gruppe, Erstellerin auch', [await ch.isChatMember(chatEv, ben), await ch.isChatMember(chatEv, mia)], [true, true])
check('Leere Nachricht', (await ch.postMessage(chatEv, benU, '   ')).ok, false)
const ballMsg = await ch.postMessage(chatEv, benU, 'Bringt jemand einen Ball mit?')
check('Ben schreibt', ballMsg.ok, true)
check('Fuer Mia neu, fuer Ben nicht', [await ch.unreadCount(mia, chatOfEv), await ch.unreadCount(ben, chatOfEv)], [1, 0])
await ch.markRead(mia, chatOfEv)
check('Gelesen: nichts mehr neu', await ch.unreadCount(mia, chatOfEv), 0)
check('API: Chat auf der Terminseite', (await api.eventDetail(chatEv, { ...miaU, email: '', display_name: 'Mia' } as never)).chat, { member: true, series: false, count: 1, unread: 0 })
check('API: Fremde sehen nur die Zahl', (await api.eventDetail(chatEv, null)).chat, { member: false, series: false, count: 1, unread: 0 })
const ballAnswer = await ch.postMessage(chatEv, miaU, 'Ich hab einen')
check('Ben darf Mias Nachricht nicht loeschen', (await ch.deleteMessage(ballAnswer.ok ? ballAnswer.message.id : '', benU)).ok, false)
check('Mia als Erstellerin darf Bens loeschen', (await ch.deleteMessage(ballMsg.ok ? ballMsg.message.id : '', miaU)).ok, true)
check('Geloeschtes fehlt', (await ch.chatMessages(chatOfEv)).map((m) => m.body), ['Ich hab einen'])
await ev.leaveEvent(chatEv.id, ben)
check('Nach dem Absagen nicht mehr in der Gruppe', await ch.isChatMember(chatEv, ben), false)

// Serie: ein Chat fuer alle Wochen
const seriesOcc = await query<{ id: string }>('select id from event where series_id = $1 order by series_index', [privSeries])
const occFirst = (await ev.getEvent(seriesOcc[0]!.id))!
const occSecond = (await ev.getEvent(seriesOcc[1]!.id))!
await ev.joinEvent(occSecond.id, ben, null)
check('Serie: Zusage bei irgendeinem Termin reicht', await ch.isChatMember(occFirst, ben), true)
const weekMsg = await ch.postMessage(occSecond, benU, 'Bin nächste Woche dabei')
check('Serie: derselbe Chat in jeder Woche', (await ch.chatMessages(ch.chatOf(occFirst))).map((m) => m.body), ['Bin nächste Woche dabei'])
check('Serie: Nachricht haengt an der Serie, nicht am Termin',
  await queryOne('select event_id from comment where id = $1', [weekMsg.ok ? weekMsg.message.id : '']), { event_id: null })
check('Serie: Mia darf als Erstellerin loeschen', (await ch.deleteMessage(weekMsg.ok ? weekMsg.message.id : '', miaU)).ok, true)

console.log('\nFolgen')
const pe = await import('../src/lib/people.ts')
await follows.followUser(ben, mia)
check('Folgen ohne Anfrage', await pe.relation(ben, mia), { i_follow: true, follows_me: false, friends: false })
await follows.followUser(mia, ben)
check('Gegenseitig heisst Freunde', (await pe.relation(ben, mia)).friends, true)
check('Listen mit Freunden', (await pe.followLists(ben)).following.filter((p) => p.id === mia).map((p) => p.friends), [true])
const miaPerson = await pe.personJson(mia, null)
check('Person: kommender Termin am Treffpunkt', miaPerson?.events.some((e) => mpEvent.ok && e.id === mpEvent.id), true)
check('Person: nur mit Link fehlt', miaPerson?.events.some((e) => e.id === occFirst.id), false)
check('Unbekannte Person', await pe.personJson('00000000-0000-4000-8000-000000000000', null), null)
await follows.unfollowUser(ben, mia)
check('Entfolgen', (await pe.relation(ben, mia)).i_follow, false)

// --- Vertrauen (KONZEPT.md E22) ---------------------------------------------

console.log('\nVertrauen')
const tr = await import('../src/lib/trust.ts')
const [timo, ute, vic, wen] = await Promise.all([makeUser('Timo'), makeUser('Ute'), makeUser('Vic'), makeUser('Wen')])
const pastEvent = async (creator: string, hoursAgo: number, status = 'active') =>
  (await queryOne<{ id: string }>(
    `insert into event (place_id, creator_id, activity, starts_at, duration_min, share_slug, status)
     values ($1, $2, 'Fußball', now() - make_interval(hours => $3), 60, $4, $5) returning id`,
    [place!.id, creator, hoursAgo, ev.newSlug(), status],
  ))!.id
const metId = await pastEvent(timo, 3)
for (const [u, st] of [[timo, 'in'], [ute, 'in'], [vic, 'in'], [wen, 'waiting']] as const) {
  await exec('insert into rsvp (event_id, user_id, status) values ($1, $2, $3)', [metId, u, st])
}
const met = (await ev.getEvent(metId))!
check('Bestaetigen darf nur, wer angelegt hat', [tr.canConfirmAttendance(met, timo), tr.canConfirmAttendance(met, ute)], [true, false])
check('Ute darf nicht bestaetigen', (await tr.confirmAttendance(met, ute, [ute])).ok, false)
check('Tim bestaetigt: Ute war da, Vic nicht', (await tr.confirmAttendance(met, timo, [ute])).ok, true)
check('Wer war da', (await query<{ user_id: string; attended: boolean | null }>('select user_id, attended from rsvp where event_id = $1', [metId]))
  .map((r) => [r.user_id === timo ? 'Tim' : r.user_id === ute ? 'Ute' : r.user_id === vic ? 'Vic' : 'Wen', r.attended]).sort(),
  [['Tim', true], ['Ute', true], ['Vic', false], ['Wen', null]])
check('Ute: ein Treffen, 1 von 1', await tr.trustOf(ute).then((t) => [t?.meetings, t?.attended, t?.confirmed]), [1, 1, 1])
check('Vic: kein Treffen, 0 von 1', await tr.trustOf(vic).then((t) => [t?.meetings, t?.attended, t?.confirmed]), [0, 0, 1])
check('Tim: eigenes Treffen zaehlt, aber nicht als Zuverlaessigkeit', await tr.trustOf(timo).then((t) => [t?.meetings, t?.confirmed]), [1, 0])
const aloneId = await pastEvent(timo, 5)
await exec(`insert into rsvp (event_id, user_id, status) values ($1, $2, 'in')`, [aloneId, timo])
await tr.confirmAttendance((await ev.getEvent(aloneId))!, timo, [])
check('Allein ist kein Treffen', (await tr.trustOf(timo))?.meetings, 1)

check('Ute darf Tim loben', await tr.canGiveKudos(met, ute, timo), true)
check('Niemand lobt, wer nicht da war, oder wer nur wartete', [await tr.canGiveKudos(met, ute, vic), await tr.canGiveKudos(met, vic, ute), await tr.canGiveKudos(met, wen, ute)], [false, false, false])
check('Sich selbst loben geht nicht', await tr.canGiveKudos(met, ute, ute), false)
check('Ute gibt Tim zwei Abzeichen', (await tr.giveKudos(met, ute, timo, ['zuverlaessig', 'freundlich'])).ok, true)
check('Unbekanntes Abzeichen', (await tr.giveKudos(met, ute, timo, ['boese'])).ok, false)
await tr.giveKudos(met, ute, timo, ['puenktlich'])
check('Neu setzen ersetzt', (await tr.trustOf(timo))?.kudos, { zuverlaessig: 0, freundlich: 0, puenktlich: 1 })
check('Was Ute gegeben hat', [...(await tr.kudosGiven(metId, ute)).entries()], [[timo, ['puenktlich']]])

const futureMet = (await ev.getEvent(mpEvent.ok ? mpEvent.id : ''))!
const oldMet = (await ev.getEvent(await pastEvent(timo, 24 * 40)))!
const cancelledMet = (await ev.getEvent(await pastEvent(timo, 3, 'cancelled')))!
check('Erst nach dem Termin, hoechstens 30 Tage, nicht abgesagt',
  [tr.inAfterWindow(futureMet), tr.inAfterWindow(oldMet), tr.inAfterWindow(cancelledMet), tr.inAfterWindow(met)], [false, false, false, true])

const timView = await api.eventDetail(met, { id: timo, is_admin: false } as never) as unknown as {
  after: { can_confirm: boolean; confirmed: boolean }; participants: { id: string; attended: boolean | null }[] }
check('API: Tim sieht, wer da war', [timView.after, timView.participants.find((p) => p.id === ute)?.attended], [{ can_confirm: true, confirmed: true }, true])
const uteView = await api.eventDetail(met, { id: ute, is_admin: false } as never) as unknown as {
  after: { can_confirm: boolean }; participants: { id: string; attended: boolean | null; can_kudos: boolean; my_kudos: string[] }[] }
const timForUte = uteView.participants.find((p) => p.id === timo)
check('API: Ute sieht ihre Abzeichen, aber nicht, wer da war', [uteView.after.can_confirm, timForUte?.can_kudos, timForUte?.my_kudos, timForUte?.attended], [false, true, ['puenktlich'], null])
const utePerson = await pe.personJson(ute, null)
check('Person: Mitglied seit und Treffen', [typeof utePerson?.trust?.member_since, utePerson?.trust?.meetings], ['string', 1])
check('Export: vergebene Abzeichen', ((await acct.exportUserData(ute))?.abzeichen_vergeben as unknown[]).length, 1)

// --- Freizeit statt nur Sport (E23) und Zielgruppe (E24) -------------------

console.log('\nKategorien')
const acts = await import('../src/lib/activities.ts')
check('Schluessel der Aktivitaeten sind einmalig', new Set(acts.ACTIVITIES.map((a) => a.key)).size, acts.ACTIVITIES.length)
check('Jede Aktivitaet hat eine bekannte Kategorie', acts.ACTIVITIES.every((a) => acts.isCategoryKey(a.category)), true)
check('Kategorien', [acts.categoryOf('kaffee'), acts.categoryOf('fussball'), acts.categoryOf('walking'), acts.categoryOf('gebet'), acts.categoryOf(null)],
  ['essen', 'sport', 'draussen', 'glaube', null])
check('Kaffee als Freitext', acts.activityKeyFromText('Kaffee'), 'kaffee')
const [fee, max] = await Promise.all([makeUser('Fee'), makeUser('Max')])
const feeU = { id: fee, is_admin: false }
const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
const coffee = await ew.createEvent(feeU, mpId, { ...base, activity: 'Kaffee', starts_at: soon(5) }, true)
check('Kaffee bekommt die Kategorie Kaffee und Essen', coffee.ok ? (await ev.getEvent(coffee.id))?.category : null, 'essen')
const beerpong = await ew.createEvent(feeU, mpId, { ...base, activity: 'Bierpong', category: 'spiele', starts_at: soon(6) }, true)
check('Freitext mit gewaehlter Kategorie', beerpong.ok ? (await ev.getEvent(beerpong.id))?.category : null, 'spiele')
check('Unbekannte Kategorie', await ew.createEvent(feeU, mpId, { ...base, activity: 'Bierpong', category: 'quatsch', starts_at: soon(6) }, true),
  { ok: false, error: 'Unbekannte Kategorie.', field: 'category' })
const onlyCoffee = { ...h, sports: [], categories: ['essen'] }
const feed = async (a: typeof h) => (await ar.eventsInAreas([a])).map((e) => e.id)
const coffeeFeed = await feed(onlyCoffee)
check('Gegend nur Kaffee und Essen: Kaffee drin, Bierpong nicht', [coffee.ok && coffeeFeed.includes(coffee.id), beerpong.ok && coffeeFeed.includes(beerpong.id)], [true, false])
const gamesAndBall = await feed({ ...h, sports: ['fussball'], categories: ['spiele'] })
check('Gegend Spiele plus Fussball: Bierpong ueber die Kategorie', beerpong.ok && gamesAndBall.includes(beerpong.id), true)
check('API: Kategorie im Termin', coffee.ok ? (await api.eventDetail((await ev.getEvent(coffee.id))!, null)).category_label : null, 'Kaffee und Essen')
await ar.saveAppAreas(max, [onlyCoffee])
check('Gegend mit Kategorien zurueck in ihrer Form', (await ar.loadAppAreas(max))[0]?.categories, ['essen'])
const subsLib = await import('../src/lib/subscriptions.ts')
const near0 = { place_id: '00000000-0000-4000-8000-000000000000', lat: h.lat, lon: h.lon, exclude: fee }
check('Nachricht nur bei passender Kategorie',
  [(await subsLib.subscribersForEvent({ ...near0, activityKey: 'kaffee', category: 'essen' })).includes(max),
   (await subsLib.subscribersForEvent({ ...near0, activityKey: 'fussball', category: 'sport' })).includes(max)], [true, false])
await ar.saveAppAreas(max, [])

console.log('\nZielgruppe')
const au = await import('../src/lib/audience.ts')
check('Alle drei Geschlechter heisst alle', au.parseAudience({ for_genders: ['male', 'female', 'diverse'] }), { ok: true, audience: { for_genders: null, min_age: null, max_age: null } })
check('Nur Frauen und divers', au.parseAudience({ for_genders: ['diverse', 'female'] }), { ok: true, audience: { for_genders: ['female', 'diverse'], min_age: null, max_age: null } })
check('Alter: von groesser als bis', au.parseAudience({ min_age: 40, max_age: 25 }).ok, false)
check('Alter unter 16', au.parseAudience({ min_age: 12 }).ok, false)
check('Beschriftungen', [
  au.audienceLabel({ for_genders: ['female'], min_age: 25, max_age: 40 }),
  au.audienceLabel({ for_genders: ['female', 'diverse'], min_age: null, max_age: null }),
  au.audienceLabel({ for_genders: null, min_age: 30, max_age: null }),
  au.audienceLabel({ for_genders: null, min_age: null, max_age: null }),
], ['Nur für Frauen, 25 bis 40 Jahre', 'Nur für Frauen und diverse Menschen', 'Ab 30 Jahren', null])
const thisYear = new Date().getFullYear()
check('Geburtsjahr: unter 16 geht nicht', au.parseBirthYear(thisYear - 10), { ok: false, error: 'Die App ist ab 16 Jahren.' })
check('Geburtsjahr: 1990', au.parseBirthYear(1990), { ok: true, value: 1990 })
const womenOnly = { ...base, activity: 'Kaffee', for_genders: ['female'], min_age: 25, max_age: 40, starts_at: soon(7) }
const noGender = await ew.createEvent(feeU, mpId, womenOnly, true)
check('Anlegen ohne eigene Angaben: Hinweis aufs Profil', !noGender.ok && 'field' in noGender ? noGender.field : null, 'audience')
await exec(`update app_user set gender = 'female', birth_year = $2 where id = $1`, [fee, thisYear - 30])
const ladies = await ew.createEvent(feeU, mpId, { ...womenOnly, starts_at: soon(7) }, true, { freq: 'weekly' })
check('Frau, 30: legt den Termin an', ladies.ok, true)
const ladiesEv = (await ev.getEvent(ladies.ok ? ladies.id : ''))!
check('Mann ohne Angabe: Hinweis aufs Profil', (await au.joinProblem(ladiesEv, max))?.includes('Geschlecht'), true)
await exec(`update app_user set gender = 'male', birth_year = $2 where id = $1`, [max, thisYear - 30])
check('Mann: passt nicht', await au.joinProblem(ladiesEv, max), 'Nur für Frauen, 25 bis 40 Jahre.')
await exec(`update app_user set gender = 'female', birth_year = $2 where id = $1`, [max, thisYear - 50])
check('Frau, 50: passt nicht', await au.joinProblem(ladiesEv, max), 'Nur für Frauen, 25 bis 40 Jahre.')
await exec(`update app_user set birth_year = $2 where id = $1`, [max, thisYear - 26])
check('Frau, 26: passt', await au.joinProblem(ladiesEv, max), null)
check('Wer angelegt hat, passt immer', await au.joinProblem(ladiesEv, fee), null)
check('Serie uebernimmt Zielgruppe und Kategorie',
  (await query<{ for_genders: string[]; min_age: number; category: string }>('select for_genders, min_age, category from event where series_id = $1 order by series_index', [ladiesEv.series_id]))
    .map((r) => [r.for_genders, r.min_age, r.category]),
  [[['female'], 25, 'essen'], [['female'], 25, 'essen']])
const ladiesForMax = await api.eventDetail(ladiesEv, { id: max, is_admin: false } as never)
check('API: Zielgruppe und ob ich passe', [ladiesForMax.audience?.label, ladiesForMax.audience_problem], ['Nur für Frauen, 25 bis 40 Jahre', null])
check('Liste: Zielgruppe als Satz', (await api.eventSummary(ladiesEv)).audience, 'Nur für Frauen, 25 bis 40 Jahre')

console.log('\nFeedback')
await exec(`insert into feedback (user_id, text) values ($1, 'Dunkelmodus bitte')`, [mia])
for (let i = 0; i < 9; i++) await exec(`insert into feedback (user_id, text) values ($1, 'mehr')`, [mia])
check('Zehn Ideen am Tag: Grenze', (await lim.checkLimit(miaU, 'feedback')) !== null, true)
const annasExport = await acct.exportUserData(mia)
check('Ideen stehen im Datenexport', (annasExport?.ideen_und_feedback as unknown[]).length, 10)

// --- Ende -----------------------------------------------------------------

await closeDb()
rmSync(dir, { recursive: true, force: true })

console.log(`\n${checks - failures} von ${checks} Prüfungen bestanden.`)
if (failures > 0) {
  console.error(`${failures} fehlgeschlagen.`)
  process.exit(1)
}
