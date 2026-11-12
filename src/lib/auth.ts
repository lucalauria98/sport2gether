import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { after } from 'next/server'
import { query, queryOne, exec } from './db'
import { send } from './mail'
import { APP_NAME } from './brand'

/**
 * Anmeldung per Magic Link (KONZEPT.md E7).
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

/**
 * Erzeugt einen Anmeldelink und legt ihn in den Postausgang.
 * Gibt den Link zurueck, damit die Entwicklungsumgebung ihn anzeigen kann,
 * oder null, wenn die Begrenzung greift.
 */
export async function requestMagicLink(
  rawEmail: string,
  ip: string | null = null,
): Promise<string | null> {
  const email = normalizeEmail(rawEmail)

  // Begrenzung ueber die Datenbank, nicht ueber Prozessspeicher: Serverless
  // startet viele Instanzen. Unabhaengig davon, ob es ein Konto gibt.
  if (await isRateLimited(email, ip)) return null

  const t = token()
  const expires = new Date(Date.now() + TOKEN_TTL_MIN * 60_000)

  await exec('insert into login_token (token, email, expires_at, ip) values ($1, $2, $3, $4)', [
    t,
    email,
    expires,
    ip,
  ])

  // Aufraeumen nach der Antwort; after() haelt die Funktion auf Serverless
  // am Leben, bis die Arbeit fertig ist
  after(() => maybePurgeExpired())

  const base = process.env.APP_URL ?? 'http://localhost:3000'
  const link = `${base}/anmelden/${t}`

  await send(
    email,
    `Dein Anmeldelink für ${APP_NAME}`,
    `Hallo,\n\nmit diesem Link meldest du dich an:\n\n${link}\n\n` +
      `Der Link gilt ${TOKEN_TTL_MIN} Minuten und nur einmal.\n\n` +
      `Wenn du das nicht warst, ignoriere diese E-Mail einfach.`,
  )

  return link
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

  let user = await queryOne<User>('select * from app_user where email = $1', [row.email])

  if (!user) {
    const fallbackName = row.email.split('@')[0] ?? 'Neu hier'
    user = await queryOne<User>(
      `insert into app_user (email, display_name) values ($1, $2) returning *`,
      [row.email, fallbackName],
    )
  }
  if (!user || user.blocked_at) return null

  const sessionId = token()
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000)
  await exec('insert into user_session (id, user_id, expires_at) values ($1, $2, $3)', [
    sessionId,
    user.id,
    expires,
  ])

  const jar = await cookies()
  jar.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  })

  return user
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
