import { createHash, randomBytes, randomInt } from 'node:crypto'
import { cookies } from 'next/headers'
import { after } from 'next/server'
import { query, queryOne, exec } from './db'
import { send } from './mail'
import { APP_NAME } from './brand'

/**
 * Anmeldung per Magic Link (KONZEPT.md E7), fuer die App zusaetzlich per
 * sechsstelligem Code aus derselben Mail. Die App bekommt als Token die
 * Kennung einer Sitzung, genau wie das Cookie der Webseite.
 *
 * Bewusst selbst gebaut statt an einen Anmeldedienst gebunden. Die Nutzer-id
 * ist unsere eigene, die Kennung eines externen Dienstes waere nur ein Feld
 * daneben. Damit bleibt der Umzug aus KONZEPT.md Abschnitt 7 moeglich.
 *
 * Anmeldung mit Apple und Google fehlt im MVP noch und ist die naechste
 * Ausbaustufe. Beide wuerden nur auth_provider und auth_provider_id fuellen,
 * ohne dass sich sonst etwas aendert.
 */

export const SESSION_COOKIE = 's2g_session'

const TOKEN_TTL_MIN = 30
/** Der Code fuer die App gilt kuerzer als der Link, weil er sich raten liesse. */
export const CODE_TTL_MIN = 10
export const CODE_MAX_ATTEMPTS = 5
const SESSION_TTL_DAYS = 90

export type User = {
  id: string
  email: string
  display_name: string
  bio: string | null
  photo_url: string | null
  sports: string[]
  is_admin: boolean
  blocked_at: Date | null
  /** Freiwillig, nur fuer Termine mit Zielgruppe (E24) */
  gender?: string | null
  birth_year?: number | null
}

function token(): string {
  return randomBytes(24).toString('base64url')
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export const LIMIT_PER_EMAIL = 3
export const LIMIT_EMAIL_WINDOW_MIN = 30
export const LIMIT_PER_IP = 10
export const LIMIT_IP_WINDOW_MIN = 60

/** Erster Eintrag aus x-forwarded-for, sonst null. */
export function clientIp(forwardedFor: string | null | undefined): string | null {
  const first = forwardedFor?.split(',')[0]?.trim()
  return first ? first : null
}

/** Hat diese Adresse oder IP ihr Kontingent an Anmeldelinks ausgeschoepft? */
export async function isRateLimited(email: string, ip: string | null): Promise<boolean> {
  const byEmail = await queryOne<{ n: string }>(
    `select count(*) as n from login_token
     where email = $1 and created_at > now() - make_interval(mins => $2::int)`,
    [email, LIMIT_EMAIL_WINDOW_MIN],
  )
  if (Number(byEmail?.n ?? 0) >= LIMIT_PER_EMAIL) return true
  if (!ip) return false
  const byIp = await queryOne<{ n: string }>(
    `select count(*) as n from login_token
     where ip = $1 and created_at > now() - make_interval(mins => $2::int)`,
    [ip, LIMIT_IP_WINDOW_MIN],
  )
  return Number(byIp?.n ?? 0) >= LIMIT_PER_IP
}

/** Sechs Ziffern, gleichverteilt. */
export function newLoginCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex')
}

/**
 * Legt einen Anmeldelink mit Code an, ohne Mail. Null, wenn die Begrenzung
 * greift. Getrennt von requestLogin, damit der Selbsttest es pruefen kann.
 */
export async function createLoginToken(
  email: string,
  ip: string | null,
): Promise<{ token: string; code: string } | null> {
  // Begrenzung ueber die Datenbank, nicht ueber Prozessspeicher: Serverless
  // startet viele Instanzen. Unabhaengig davon, ob es ein Konto gibt.
  if (await isRateLimited(email, ip)) return null

  const t = token()
  const code = newLoginCode()
  const expires = new Date(Date.now() + TOKEN_TTL_MIN * 60_000)
  await exec(
    `insert into login_token (token, email, expires_at, ip, code_hash)
     values ($1, $2, $3, $4, $5)`,
    [t, email, expires, ip, hashCode(code)],
  )
  return { token: t, code }
}

/**
 * Schickt eine Mail mit Anmeldelink (fuer die Webseite) und Code (fuer die
 * App). Gibt Link und Code zurueck, damit die Entwicklungsumgebung sie ohne
 * Versanddienst anzeigen kann, oder null, wenn die Begrenzung greift.
 */
export async function requestLogin(
  rawEmail: string,
  ip: string | null = null,
): Promise<{ link: string; code: string } | null> {
  const email = normalizeEmail(rawEmail)
  const created = await createLoginToken(email, ip)
  if (!created) return null

  // Aufraeumen nach der Antwort; after() haelt die Funktion auf Serverless
  // am Leben, bis die Arbeit fertig ist. Ausserhalb einer Anfrage (Skripte)
  // gibt es after() nicht, dann einfach nebenher.
  try {
    after(() => maybePurgeExpired())
  } catch {
    void maybePurgeExpired()
  }

  const base = process.env.APP_URL ?? 'http://localhost:3000'
  const link = `${base}/anmelden/${created.token}`

  await send(
    email,
    `${created.code} ist dein Code für ${APP_NAME}`,
    `Hallo,\n\ndein Code für die App:\n\n${created.code}\n\n` +
      `Er gilt ${CODE_TTL_MIN} Minuten. Auf der Webseite meldest du dich mit diesem Link an:\n\n` +
      `${link}\n\nDer Link gilt ${TOKEN_TTL_MIN} Minuten. Code und Link gelten nur einmal.\n\n` +
      `Wenn du das nicht warst, ignoriere diese E-Mail einfach.`,
  )

  return { link, code: created.code }
}

/** Fuer die Webseite: nur der Link. */
export async function requestMagicLink(
  rawEmail: string,
  ip: string | null = null,
): Promise<string | null> {
  return (await requestLogin(rawEmail, ip))?.link ?? null
}

/**
 * Sucht das Konto zur Adresse oder legt es an. Der vorlaeufige Name ist der
 * Teil vor dem @, deshalb fragt die App bei neuen Konten nach einem Namen.
 */
async function findOrCreateUser(email: string): Promise<{ user: User; created: boolean } | null> {
  const existing = await queryOne<User>('select * from app_user where email = $1', [email])
  if (existing) return existing.blocked_at ? null : { user: existing, created: false }

  const fallbackName = email.split('@')[0] || 'Neu hier'
  const user = await queryOne<User>(
    `insert into app_user (email, display_name) values ($1, $2) returning *`,
    [email, fallbackName],
  )
  return user ? { user, created: true } : null
}

/** Neue Sitzung. Ihre Kennung ist zugleich der Token der App. */
async function createSession(userId: string): Promise<{ id: string; expires: Date }> {
  const id = token()
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000)
  await exec('insert into user_session (id, user_id, expires_at) values ($1, $2, $3)', [
    id,
    userId,
    expires,
  ])
  return { id, expires }
}

/** Loest einen Anmeldelink ein und setzt das Sitzungs-Cookie. */
export async function redeemMagicLink(t: string): Promise<User | null> {
  const row = await queryOne<{ email: string }>(
    `update login_token set used_at = now()
     where token = $1 and used_at is null and expires_at > now()
     returning email`,
    [t],
  )
  if (!row) return null

  const found = await findOrCreateUser(row.email)
  if (!found) return null

  const session = await createSession(found.user.id)
  const jar = await cookies()
  jar.set(SESSION_COOKIE, session.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: session.expires,
  })

  return found.user
}

export type CodeResult =
  | { ok: true; user: User; token: string; created: boolean }
  | { ok: false; error: string }

/**
 * Loest den Code aus der Mail ein (App). Es zaehlt nur der zuletzt
 * angeforderte Code einer Adresse, sonst wuerden mehrere offene Codes die
 * Trefferchance beim Raten vervielfachen. Nach fuenf Fehlversuchen ist er
 * verbraucht.
 */
export async function redeemLoginCode(rawEmail: string, rawCode: string): Promise<CodeResult> {
  const email = normalizeEmail(rawEmail)
  const code = rawCode.replace(/\s/g, '')
  const wrong = { ok: false, error: 'Der Code stimmt nicht.' } as const
  const expired = {
    ok: false,
    error: 'Der Code gilt nicht mehr. Fordere bitte einen neuen an.',
  } as const

  const row = await queryOne<{
    token: string
    code_hash: string | null
    code_attempts: number
    used_at: Date | null
    fresh: boolean
  }>(
    `select token, code_hash, code_attempts, used_at,
            created_at > now() - make_interval(mins => $2::int) as fresh
       from login_token where email = $1
      order by created_at desc limit 1`,
    [email, CODE_TTL_MIN],
  )
  if (!row || !row.code_hash) return expired
  if (row.used_at || !row.fresh || row.code_attempts >= CODE_MAX_ATTEMPTS) return expired
  if (!/^\d{6}$/.test(code)) return wrong

  if (hashCode(code) !== row.code_hash) {
    const bumped = await queryOne<{ code_attempts: number }>(
      `update login_token set code_attempts = code_attempts + 1
        where token = $1 returning code_attempts`,
      [row.token],
    )
    if ((bumped?.code_attempts ?? CODE_MAX_ATTEMPTS) >= CODE_MAX_ATTEMPTS) {
      return { ok: false, error: 'Zu viele Fehlversuche. Fordere bitte einen neuen Code an.' }
    }
    return wrong
  }

  // Gleichzeitige Versuche: nur einer gewinnt
  const used = await queryOne<{ token: string }>(
    `update login_token set used_at = now()
      where token = $1 and used_at is null returning token`,
    [row.token],
  )
  if (!used) return expired

  const found = await findOrCreateUser(email)
  if (!found) return { ok: false, error: 'Dieses Konto ist gesperrt.' }

  const session = await createSession(found.user.id)
  return { ok: true, user: found.user, token: session.id, created: found.created }
}

/** Der Nutzer zu einem Token der App (Authorization: Bearer ...). */
export async function userFromToken(t: string | null | undefined): Promise<User | null> {
  if (!t) return null
  return queryOne<User>(
    `select u.* from user_session s
     join app_user u on u.id = s.user_id
     where s.id = $1 and s.expires_at > now() and u.blocked_at is null`,
    [t],
  )
}

/** Liest den Token aus "Bearer <token>". */
export function bearerToken(header: string | null | undefined): string | null {
  const m = header?.match(/^Bearer\s+(\S+)$/i)
  return m ? m[1]! : null
}

/** Abmelden in der App: die Sitzung zum Token loeschen. */
export async function deleteSession(t: string): Promise<void> {
  await exec('delete from user_session where id = $1', [t])
}

/** Pruefregel fuer den Anzeigenamen, gleich fuer Webseite und App. */
export function displayNameError(name: string): string | null {
  if (name.length < 2) return 'Bitte gib einen Namen mit mindestens zwei Zeichen an.'
  if (name.length > 60) return 'Der Name ist zu lang.'
  return null
}

/** Der angemeldete Nutzer oder null. */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies()
  const sessionId = jar.get(SESSION_COOKIE)?.value
  if (!sessionId) return null

  return queryOne<User>(
    `select u.* from user_session s
     join app_user u on u.id = s.user_id
     where s.id = $1 and s.expires_at > now() and u.blocked_at is null`,
    [sessionId],
  )
}

/** Wie currentUser, wirft aber, wenn niemand angemeldet ist. */
export async function requireUser(): Promise<User> {
  const user = await currentUser()
  if (!user) throw new Error('Dafür musst du angemeldet sein.')
  return user
}

export async function signOut(): Promise<void> {
  const jar = await cookies()
  const sessionId = jar.get(SESSION_COOKIE)?.value
  if (sessionId) await exec('delete from user_session where id = $1', [sessionId])
  jar.delete(SESSION_COOKIE)
}

/** Entfernt nur das Cookie, die Sitzungszeile ist dann schon geloescht. */
export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
}

/**
 * Aufraeumen abgelaufener Tokens und Sitzungen. Tokens bleiben eine Stunde
 * laenger, weil die Zaehlung fuer die Begrenzung sie braucht.
 */
export async function purgeExpired(): Promise<void> {
  await query("delete from login_token where expires_at < now() - interval '1 hour'")
  await query('delete from user_session where expires_at < now()')
}

const PURGE_INTERVAL_MS = 60 * 60_000
let lastPurge = 0

/**
 * Raeumt hoechstens einmal pro Stunde auf (je Serverprozess), ohne
 * anbieterspezifischen Zeitplaner (KONZEPT.md Abschnitt 7). Ein Fehler wird
 * nur protokolliert und bricht nie den Aufrufer ab. Gibt zurueck, ob
 * aufgeraeumt wurde.
 */
export async function maybePurgeExpired(now: number = Date.now()): Promise<boolean> {
  if (now - lastPurge < PURGE_INTERVAL_MS) return false
  lastPurge = now
  try {
    await purgeExpired()
    return true
  } catch (err) {
    console.error('Aufraeumen abgelaufener Eintraege fehlgeschlagen:', err)
    return false
  }
}
