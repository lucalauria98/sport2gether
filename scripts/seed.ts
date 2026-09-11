/**
 * Demo-Daten fuer die lokale Entwicklung.
 *
 * Legt ein paar Menschen und Termine an echten importierten Plaetzen an,
 * damit die Karte nicht leer aussieht. Nur fuer die Entwicklung gedacht.
 *
 * Aufruf: npm run db:seed
 */
import { randomBytes } from 'node:crypto'
import { loadEnv } from './env.ts'

loadEnv()

const { query, queryOne, exec, closeDb } = await import('../src/lib/db.ts')
const { joinEvent, newSlug } = await import('../src/lib/events.ts')
const { followUser } = await import('../src/lib/follows.ts')
const { followPlace, createRadiusSubscription } = await import('../src/lib/subscriptions.ts')
const { fanOutNewEvent } = await import('../src/lib/fanout.ts')

async function user(name: string, sports: string[]): Promise<string> {
  const email = `${name.toLowerCase()}@beispiel.de`
  const row = await queryOne<{ id: string }>(
    `insert into app_user (email, display_name, sports)
     values ($1, $2, $3::text[])
     on conflict (email) do update set display_name = excluded.display_name
     returning id`,
    [email, name, sports],
  )
  return row!.id
}

const luca = await user('Luca', ['fussball', 'outdoor_gym'])
const mira = await user('Mira', ['volleyball', 'laufen'])
const jonas = await user('Jonas', ['fussball', 'basketball'])
const sara = await user('Sara', ['fussball', 'yoga'])
const tim = await user('Tim', ['skaten', 'fussball'])

// Luca folgt Mira und Jonas und hat ein Umkreis-Abo fuer Fussball um Ohligs.
// So bekommt Luca beim Anlegen der Demo-Termine gleich Posteingang zu sehen.
await followUser(luca, mira)
await followUser(luca, jonas)
await followUser(mira, luca)
const existingSub = await queryOne('select 1 from subscription where user_id = $1 limit 1', [luca])
if (!existingSub) await createRadiusSubscription(luca, 51.166, 7.0075, 3000, ['fussball'])

/** Sucht einen importierten Platz mit einer bestimmten Ausstattung. */
async function place(featureKey: string): Promise<{ id: string; name: string } | null> {
  // Nur in Solingen, damit die Demo-Termine nahe Ohligs bleiben, auch wenn
  // weitere Staedte importiert sind.
  return queryOne<{ id: string; name: string }>(
    `select id, name from place
      where hidden_at is null and $1 = any(features)
        and lat between 51.13 and 51.21 and lon between 6.95 and 7.12
      order by name limit 1`,
    [featureKey],
  )
}

function at(daysAhead: number, hour: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + daysAhead)
  d.setHours(hour, 0, 0, 0)
  return d
}

type Plan = {
  featureKey: string
  activity: string
  title: string
  description: string
  when: Date
  duration: number
  max: number | null
  min: number | null
  creator: string
  guests: { id: string; message: string | null }[]
  chat: { by: string; body: string }[]
  visibility?: 'public' | 'link'
}

const plans: Plan[] = [
  {
    featureKey: 'fussball',
    activity: 'Fußball',
    title: '5 gegen 5, wir brauchen noch Leute',
    description: 'Bringt helle und dunkle Shirts mit. Zwei Bälle sind da.',
    when: at(2, 18),
    duration: 90,
    max: 10,
    min: 6,
    creator: luca,
    guests: [
      { id: jonas, message: 'Bin dabei, komme mit dem Rad.' },
      { id: sara, message: null },
      { id: tim, message: 'Muss um 19:30 weg.' },
    ],
    chat: [
      { by: jonas, body: 'Steht das auch bei Regen?' },
      { by: luca, body: 'Ja, der Platz ist Kunstrasen. Nur bei Gewitter nicht.' },
    ],
  },
  {
    featureKey: 'outdoor_gym',
    activity: 'Calisthenics',
    title: 'Morgens trainieren statt allein',
    description: 'Lockeres Training, alle Niveaus. Ich zeige dir gern die Übungen.',
    when: at(1, 8),
    duration: 60,
    max: null,
    min: null,
    creator: mira,
    guests: [{ id: luca, message: 'Endlich mal nicht allein.' }],
    chat: [],
  },
  {
    featureKey: 'volleyball',
    activity: 'Volleyball',
    title: 'Zwei gegen zwei, gern mehr',
    description: 'Netz bringe ich mit.',
    when: at(3, 17),
    duration: 120,
    // Absichtlich enger als die Zahl der Zusagen, damit die Warteliste und das
    // automatische Nachruecken in der Demo sichtbar sind.
    max: 3,
    min: 4,
    creator: mira,
    guests: [
      { id: sara, message: null },
      { id: tim, message: null },
      { id: jonas, message: 'Falls jemand abspringt, ich bin da.' },
    ],
    chat: [],
  },
  {
    featureKey: 'tischtennis',
    activity: 'Tischtennis',
    title: 'Rundlauf nach Feierabend',
    description: 'Schläger sind da, einfach vorbeikommen.',
    when: at(4, 19),
    duration: 90,
    max: null,
    min: null,
    creator: tim,
    guests: [{ id: luca, message: null }],
    chat: [],
  },
  {
    // Nur ueber den Einladungslink erreichbar (KONZEPT.md E6). Taucht auf der
    // Karte und in Listen nicht auf.
    featureKey: 'basketball',
    activity: 'Basketball',
    title: 'Interne Runde',
    description: 'Nur wir, Link nicht weitergeben.',
    when: at(2, 20),
    duration: 60,
    max: null,
    min: null,
    creator: jonas,
    guests: [{ id: tim, message: null }],
    chat: [],
    visibility: 'link',
  },
]

let created = 0

for (const plan of plans) {
  const p = await place(plan.featureKey)
  if (!p) {
    console.log(`  uebersprungen: kein Platz mit ${plan.featureKey} gefunden`)
    continue
  }

  // Demo-Titel sind eindeutig. Nicht ueber den Ort pruefen, denn der kann
  // nach einem Import in einer Anlage aufgegangen sein.
  const exists = await queryOne<{ id: string }>(`select id from event where title = $1`, [
    plan.title,
  ])
  if (exists) continue

  const row = await queryOne<{ id: string }>(
    `insert into event (place_id, creator_id, activity, title, description, starts_at,
                        duration_min, max_participants, min_participants, visibility, share_slug)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [
      p.id,
      plan.creator,
      plan.activity,
      plan.title,
      plan.description,
      plan.when,
      plan.duration,
      plan.max,
      plan.min,
      plan.visibility ?? 'public',
      plan.visibility === 'link' ? 'demo-einladung' : newSlug(),
    ],
  )

  // Luca folgt dem Ort, damit der neue Termin im Posteingang landet.
  if (plan.creator !== luca) await followPlace(luca, p.id)

  await joinEvent(row!.id, plan.creator, null)
  await fanOutNewEvent(row!.id)
  for (const g of plan.guests) await joinEvent(row!.id, g.id, g.message)
  for (const c of plan.chat) {
    await exec('insert into comment (event_id, user_id, body) values ($1,$2,$3)', [
      row!.id,
      c.by,
      c.body,
    ])
  }

  created++
  console.log(`  ${plan.title}  →  ${p.name}`)
}

// Eine angemeldete Sitzung fuer Luca, damit man sofort loslegen kann.
const sessionId = randomBytes(24).toString('base64url')
await exec(
  `insert into user_session (id, user_id, expires_at)
   values ($1, $2, now() + interval '90 days')`,
  [sessionId, luca],
)

const [{ n }] = await query<{ n: number }>('select count(*)::int as n from event')

console.log(`\n${created} Termine angelegt, ${n} insgesamt.`)
console.log('\nUm als "Luca" angemeldet zu sein, setz im Browser dieses Cookie:')
console.log(`  s2g_session = ${sessionId}`)
console.log('Oder melde dich normal unter /anmelden an, der Link erscheint dort direkt.')

await closeDb()
