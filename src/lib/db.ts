/**
 * Datenbankzugriff.
 *
 * Setzt KONZEPT.md Abschnitt 7 Regel 5 um: der Zugriff laeuft ueber einen
 * gewoehnlichen Verbindungsstring. Ist DATABASE_URL gesetzt, sprechen wir mit
 * einem echten Postgres-Server. Ist er leer, laeuft PGlite aus ./.data.
 *
 * PGlite IST Postgres, nur als WASM im selben Prozess. Das SQL ist in beiden
 * Faellen identisch. Der Umzug auf Supabase, Hetzner oder sonstwohin ist damit
 * genau eine Zeile in der .env und kein Umbau.
 *
 * Es wird bewusst KEIN anbieterspezifisches Feature benutzt und die
 * Rechtepruefung liegt vollstaendig im Anwendungscode, nicht in der Datenbank.
 */

export type Row = Record<string, unknown>
export type QueryResult<T = Row> = { rows: T[] }

interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<QueryResult<T>>
  /** Mehrere Anweisungen am Stueck, ohne Parameter. Fuer Migrationen. */
  script(sql: string): Promise<void>
  close(): Promise<void>
}

async function createPgDriver(connectionString: string): Promise<Driver> {
  const { default: pg } = await import('pg')
  // Poolgroesse einstellbar, weil sie von der Betriebsart abhaengt. Bei
  // Serverless (Vercel) laeuft je Instanz ein eigener Pool, deshalb klein
  // halten und beim Anbieter den Verbindungs-Pooler nehmen, sonst sind die
  // Verbindungen der Datenbank schnell aufgebraucht.
  const max = Number(process.env.DATABASE_POOL_MAX ?? 10)
  const pool = new pg.Pool({ connectionString, max: Number.isFinite(max) ? max : 10 })
  return {
    async query<T = Row>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params)
      return { rows: res.rows as T[] }
    },
    async script(sql: string) {
      // Ohne Parameter nutzt node-postgres das simple Query Protocol, das
      // mehrere durch Semikolon getrennte Anweisungen erlaubt.
      await pool.query(sql)
    },
    async close() {
      await pool.end()
    },
  }
}

async function createPgliteDriver(dataDir: string): Promise<Driver> {
  const { PGlite } = await import('@electric-sql/pglite')
  const client = await PGlite.create(dataDir)
  return {
    async query<T = Row>(sql: string, params: unknown[] = []) {
      const res = await client.query(sql, params)
      return { rows: res.rows as T[] }
    },
    async script(sql: string) {
      await client.exec(sql)
    },
    async close() {
      await client.close()
    },
  }
}

const DATA_DIR = process.env.PGLITE_DIR ?? './.data'

// In der Entwicklung laedt Next Module bei jeder Aenderung neu. Ohne dieses
// globale Handle wuerde jedes Mal eine zweite PGlite-Instanz auf dasselbe
// Verzeichnis zugreifen und sperren.
const globalForDb = globalThis as unknown as { __s2gDb?: Promise<Driver> }

function driver(): Promise<Driver> {
  if (!globalForDb.__s2gDb) {
    const url = process.env.DATABASE_URL?.trim()
    globalForDb.__s2gDb = url ? createPgDriver(url) : createPgliteDriver(DATA_DIR)
  }
  return globalForDb.__s2gDb
}

/** Fuehrt eine Abfrage aus und liefert alle Zeilen. */
export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const d = await driver()
  const res = await d.query<T>(sql, params)
  return res.rows
}

/** Fuehrt eine Abfrage aus und liefert die erste Zeile oder null. */
export async function queryOne<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params)
  return rows[0] ?? null
}

/** Fuehrt Anweisungen ohne Ergebnis aus. */
export async function exec(sql: string, params: unknown[] = []): Promise<void> {
  await query(sql, params)
}

/** Fuehrt ein mehrteiliges SQL-Skript aus. Nur fuer Migrationen. */
export async function execScript(sql: string): Promise<void> {
  const d = await driver()
  await d.script(sql)
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__s2gDb) {
    const d = await globalForDb.__s2gDb
    await d.close()
    globalForDb.__s2gDb = undefined
  }
}

export function usingRealPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim())
}
