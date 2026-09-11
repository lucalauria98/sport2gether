/**
 * Kopiert die lokale Datenbank auf einen echten Postgres-Server.
 *
 * Das ist der Umzug aus KONZEPT.md Leitsatz L3, als Befehl. Aufruf:
 *
 *   DATABASE_URL=postgresql://... npm run db:push
 *
 * Was passiert:
 *   1. Schema auf dem Ziel anlegen (idempotent, alles "if not exists").
 *   2. Jede Tabelle in Abhaengigkeitsreihenfolge kopieren.
 *   3. Zeilen zaehlen und vergleichen. Weicht etwas ab, bricht es ab.
 *
 * Mit --truncate wird das Ziel vorher geleert. Ohne die Angabe werden
 * bestehende Zeilen uebersprungen (on conflict do nothing), damit ein
 * abgebrochener Lauf gefahrlos wiederholt werden kann.
 *
 * Die Quelle wird nur gelesen. Es geht nichts verloren.
 */
import { readFileSync } from 'node:fs'
import { loadEnv } from './env.ts'

loadEnv()

const TARGET = process.env.DATABASE_URL?.trim()
if (!TARGET) {
  console.error('DATABASE_URL fehlt. Beispiel:')
  console.error('  DATABASE_URL=postgresql://postgres:PASSWORT@db.xxx.supabase.co:5432/postgres npm run db:push')
  process.exit(1)
}

const SOURCE_DIR = process.env.PGLITE_DIR ?? './.data'
const TRUNCATE = process.argv.includes('--truncate')

/** Reihenfolge zaehlt: Eltern vor Kindern, sonst scheitern die Fremdschluessel. */
const TABLES = [
  'app_user',
  'login_token',
  'user_session',
  'place',
  'import_area',
  'place_member',
  'subscription',
  'user_follow',
  'notification',
  'activity_suggestion',
  'outbound_click',
  'event',
  'rsvp',
  'comment',
  'report',
  'outbox',
] as const

const { PGlite } = await import('@electric-sql/pglite')
const { default: pg } = await import('pg')

console.log(`Quelle: PGlite aus ${SOURCE_DIR}`)
console.log(`Ziel:   ${TARGET.replace(/:[^:@/]+@/, ':***@')}`)
console.log('')

const local = await PGlite.create(SOURCE_DIR)
const remote = new pg.Pool({ connectionString: TARGET, max: 4 })

try {
  // --- 1. Schema -----------------------------------------------------------
  const schema = readFileSync(new URL('../src/lib/schema.sql', import.meta.url), 'utf8')
  await remote.query(schema)
  console.log('Schema auf dem Ziel angelegt.')

  if (TRUNCATE) {
    await remote.query(`truncate ${TABLES.join(', ')} cascade`)
    console.log('Ziel geleert (--truncate).')
  }
  console.log('')

  // --- 2. Kopieren ---------------------------------------------------------
  let total = 0
  for (const table of TABLES) {
    const src = await local.query<Record<string, unknown>>(`select * from ${table}`)
    const rows = src.rows
    if (rows.length === 0) {
      console.log(`  ${String(0).padStart(6)}  ${table}`)
      continue
    }

    const cols = Object.keys(rows[0]!)
    const colList = cols.map((c) => `"${c}"`).join(', ')

    // In Blöcken schreiben. Postgres nimmt hoechstens 65535 Parameter je
    // Anweisung, deshalb die Blockgroesse aus der Spaltenzahl ableiten.
    const perChunk = Math.max(1, Math.floor(60000 / cols.length))
    for (let i = 0; i < rows.length; i += perChunk) {
      const chunk = rows.slice(i, i + perChunk)
      const values: unknown[] = []
      const placeholders = chunk
        .map((row) => {
          const ph = cols.map((c) => {
            values.push(row[c])
            return `$${values.length}`
          })
          return `(${ph.join(', ')})`
        })
        .join(', ')
      await remote.query(
        `insert into ${table} (${colList}) values ${placeholders} on conflict do nothing`,
        values,
      )
    }
    total += rows.length
    console.log(`  ${String(rows.length).padStart(6)}  ${table}`)
  }

  // --- 3. Vergleichen ------------------------------------------------------
  console.log('')
  let mismatch = 0
  for (const table of TABLES) {
    const a = await local.query<{ n: number }>(`select count(*)::int as n from ${table}`)
    const b = await remote.query(`select count(*)::int as n from ${table}`)
    const here = a.rows[0]!.n
    const there = Number(b.rows[0].n)
    if (here !== there) {
      console.error(`  ABWEICHUNG ${table}: hier ${here}, dort ${there}`)
      mismatch++
    }
  }

  if (mismatch > 0) {
    console.error(`\n${mismatch} Tabellen weichen ab. Der Umzug ist NICHT vollstaendig.`)
    process.exit(1)
  }

  console.log(`Umzug vollstaendig: ${total} Zeilen, alle Tabellen stimmen ueberein.`)
  console.log('')
  console.log('Naechster Schritt: DATABASE_URL in der Umgebung der Anwendung setzen.')
  console.log('Der Code aendert sich nicht (KONZEPT.md Abschnitt 7, Regel 5).')
} finally {
  await remote.end()
  await local.close()
}
