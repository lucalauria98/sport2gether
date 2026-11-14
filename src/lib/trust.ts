import { exec, query, queryOne } from './db'
import { hasEnded, type EventRow } from './events'

/**
 * Vertrauen nach dem Prinzip Kleinanzeigen (KONZEPT.md E22).
 *
 * - "Mitglied seit" aus dem Konto.
 * - Wer wirklich da war, bestaetigt nach dem Termin die Person, die ihn
 *   angelegt hat. Daraus: bestaetigte Treffen und Zuverlaessigkeit
 *   ("8 von 9 wahrgenommen").
 * - Wer zusammen da war, kann sich Abzeichen geben: zuverlaessig, freundlich,
 *   puenktlich. Nur positiv, keine Sterne, kein Freitext. Schlechte
 *   Erfahrungen gehen ueber Melden an den Betreiber, nicht oeffentlich.
 * - Beides geht bis 30 Tage nach dem Termin, nicht bei abgesagten.
 */

export const KUDOS = ['zuverlaessig', 'freundlich', 'puenktlich'] as const
export type Kudos = (typeof KUDOS)[number]

/** So lange nach dem Ende laesst sich bestaetigen und loben. */
export const AFTER_DAYS = 30

type TrustEvent = Pick<EventRow, 'id' | 'creator_id' | 'starts_at' | 'duration_min' | 'status'>
type Fail = { ok: false; error: string; status: number }

/** Ist der Termin vorbei, nicht abgesagt und nicht zu lange her? */
export function inAfterWindow(ev: TrustEvent, now: number = Date.now()): boolean {
  if (ev.status !== 'active' || !hasEnded(ev, now)) return false
  const end = new Date(ev.starts_at).getTime() + ev.duration_min * 60_000
  return now - end <= AFTER_DAYS * 86_400_000
}

export function canConfirmAttendance(ev: TrustEvent, userId: string | null | undefined): boolean {
  return !!userId && ev.creator_id === userId && inAfterWindow(ev)
}

/** Wurde fuer diesen Termin schon bestaetigt, wer da war? */
export async function attendanceConfirmed(eventId: string): Promise<boolean> {
  return (await queryOne(`select 1 from rsvp where event_id = $1 and attended is not null limit 1`, [eventId])) !== null
}

/**
 * Bestaetigen, wer da war. present: die Ids derer, die da waren. Alle
 * anderen Zusagen gelten als nicht da. Wer angelegt hat, war da. Wiederholbar.
 */
export async function confirmAttendance(ev: TrustEvent, userId: string, present: unknown): Promise<{ ok: true } | Fail> {
  if (ev.creator_id !== userId) return { ok: false, error: 'Nur wer den Termin angelegt hat, bestätigt.', status: 403 }
  if (!inAfterWindow(ev)) {
    return { ok: false, error: 'Das geht erst nach dem Termin und bis 30 Tage danach.', status: 400 }
  }
  if (!Array.isArray(present) || !present.every((p) => typeof p === 'string')) {
    return { ok: false, error: 'Bitte wähle, wer da war.', status: 400 }
  }
  // Wer angelegt hat, zaehlt nur als da, wenn noch jemand da war. Allein
  // waere es kein Treffen.
  await exec(
    `update rsvp set attended = user_id <> $2 and user_id = any($3::uuid[])
                                or (user_id = $2 and exists (
                                      select 1 from rsvp o where o.event_id = $1 and o.status = 'in'
                                         and o.user_id <> $2 and o.user_id = any($3::uuid[])))
      where event_id = $1 and status = 'in'`,
    [ev.id, userId, present.filter((p) => /^[0-9a-f-]{36}$/i.test(p as string))],
  )
  return { ok: true }
}

/** Darf from an to ein Abzeichen fuer diesen Termin geben? */
export async function canGiveKudos(ev: TrustEvent, fromId: string | null | undefined, toId: string): Promise<boolean> {
  if (!fromId || fromId === toId || !inAfterWindow(ev)) return false
  // Beide waren zugesagt und keiner ist als "nicht da" bestaetigt
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from rsvp
      where event_id = $1 and user_id in ($2, $3) and status = 'in' and attended is not false`,
    [ev.id, fromId, toId],
  )
  return row?.n === 2
}

/** Abzeichen setzen: genau diese Arten, leer nimmt alle zurueck. */
export async function giveKudos(ev: TrustEvent, fromId: string, toId: unknown, kinds: unknown): Promise<{ ok: true } | Fail> {
  if (typeof toId !== 'string' || !(await canGiveKudos(ev, fromId, toId))) {
    return { ok: false, error: 'Abzeichen gibt es nur unter Leuten, die zusammen da waren, bis 30 Tage danach.', status: 403 }
  }
  if (!Array.isArray(kinds) || !kinds.every((k) => (KUDOS as readonly string[]).includes(k))) {
    return { ok: false, error: 'Unbekanntes Abzeichen.', status: 400 }
  }
  await exec('delete from kudos where event_id = $1 and from_user = $2 and to_user = $3', [ev.id, fromId, toId])
  for (const kind of new Set(kinds as string[])) {
    await exec('insert into kudos (event_id, from_user, to_user, kind) values ($1, $2, $3, $4)', [ev.id, fromId, toId, kind])
  }
  return { ok: true }
}

/** Was from bei diesem Termin an wen gegeben hat. */
export async function kudosGiven(eventId: string, fromId: string): Promise<Map<string, Kudos[]>> {
  const rows = await query<{ to_user: string; kind: Kudos }>(
    'select to_user, kind from kudos where event_id = $1 and from_user = $2 order by kind',
    [eventId, fromId],
  )
  const map = new Map<string, Kudos[]>()
  for (const r of rows) map.set(r.to_user, [...(map.get(r.to_user) ?? []), r.kind])
  return map
}

export type Trust = {
  member_since: Date
  /** Bestaetigte Treffen: da gewesen, von anderen bestaetigt */
  meetings: number
  /** Von wie vielen bestaetigten Zusagen wahrgenommen */
  attended: number
  confirmed: number
  kudos: Record<Kudos, number>
}

export async function trustOf(userId: string): Promise<Trust | null> {
  const row = await queryOne<{ created_at: Date; attended: number; confirmed: number; met: number }>(
    `select u.created_at,
            (select count(*)::int from rsvp r join event e on e.id = r.event_id
              where r.user_id = u.id and r.attended is true and e.status = 'active'
                and e.creator_id is distinct from u.id) as attended,
            (select count(*)::int from rsvp r join event e on e.id = r.event_id
              where r.user_id = u.id and r.attended is not null and e.status = 'active'
                and e.creator_id is distinct from u.id) as confirmed,
            (select count(*)::int from rsvp r join event e on e.id = r.event_id
              where r.user_id = u.id and r.attended is true and e.status = 'active') as met
       from app_user u where u.id = $1`,
    [userId],
  )
  if (!row) return null
  const kudosRows = await query<{ kind: Kudos; n: number }>(
    'select kind, count(*)::int as n from kudos where to_user = $1 group by kind',
    [userId],
  )
  const kudos = { zuverlaessig: 0, freundlich: 0, puenktlich: 0 } as Record<Kudos, number>
  for (const k of kudosRows) kudos[k.kind] = k.n
  return {
    member_since: row.created_at,
    meetings: row.met,
    attended: row.attended,
    confirmed: row.confirmed,
    kudos,
  }
}
