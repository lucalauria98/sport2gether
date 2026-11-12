/**
 * Gesammelte Ideen und Feedback aus der App als Markdown, zum Auswerten
 * (etwa: in Claude einfuegen, "was wiederholt sich?").
 *
 *   npm run feedback               alle offenen Eintraege zeigen
 *   npm run feedback -- --erledigt die gezeigten danach als erledigt markieren
 *
 * Spricht mit der Datenbank aus der .env, in Produktion also mit der echten.
 */
import { loadEnv } from './env.ts'

loadEnv()

const { query, exec, closeDb } = await import('../src/lib/db.ts')

const rows = await query<{ id: string; text: string; app_version: string | null; created_at: Date }>(
  `select id, text, app_version, created_at from feedback
    where handled_at is null order by created_at`,
)

console.log(`# Ideen und Feedback (${rows.length} offen)\n`)
for (const r of rows) {
  const day = new Date(r.created_at).toISOString().slice(0, 10)
  console.log(`- ${day}${r.app_version ? ` (App ${r.app_version})` : ''}: ${r.text.replace(/\s+/g, ' ')}`)
}

if (process.argv.includes('--erledigt') && rows.length > 0) {
  await exec('update feedback set handled_at = now() where id = any($1::uuid[])', [rows.map((r) => r.id)])
  console.log(`\n${rows.length} als erledigt markiert.`)
}

await closeDb()
