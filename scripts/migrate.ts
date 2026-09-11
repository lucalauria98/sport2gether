import { readFileSync } from 'node:fs'
import { loadEnv } from './env.ts'

loadEnv()

const { execScript, closeDb, usingRealPostgres } = await import('../src/lib/db.ts')

const sql = readFileSync(new URL('../src/lib/schema.sql', import.meta.url), 'utf8')

console.log(
  usingRealPostgres()
    ? 'Ziel: echter Postgres-Server aus DATABASE_URL'
    : 'Ziel: PGlite in ./.data (lokale Entwicklung)',
)

await execScript(sql)
console.log('Schema angelegt.')

await closeDb()
