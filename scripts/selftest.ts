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

// --- Ende -----------------------------------------------------------------

await closeDb()
rmSync(dir, { recursive: true, force: true })

console.log(`\n${checks - failures} von ${checks} Prüfungen bestanden.`)
if (failures > 0) {
  console.error(`${failures} fehlgeschlagen.`)
  process.exit(1)
}
