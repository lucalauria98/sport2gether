import { randomBytes } from 'node:crypto'
import { query, queryOne, exec } from './db'
import { notify } from './notify'
import { formatFull } from './format'

export type EventRow = {
  id: string
  place_id: string
  /** Leer, wenn das Konto des Erstellers geloescht wurde. */
  creator_id: string | null
  activity: string
  title: string | null
  description: string | null
  starts_at: Date
  duration_min: number
  max_participants: number | null
  min_participants: number | null
  visibility: 'public' | 'link'
  share_slug: string
  status: 'active' | 'cancelled'
  cancel_reason: string | null
  created_at: Date
  /** Teil einer Serie (E13), sonst leer */
  series_id: string | null
  series_index: number | null
  /** Kategorie (E23), leer bei aelteren Terminen */
  category?: string | null
  /** Zielgruppe (E24), leer heisst fuer alle */
  for_genders?: string[] | null
  min_age?: number | null
  max_age?: number | null
}

export type EventWithPlace = EventRow & {
  place_name: string
  /** Frei gewaehlter Treffpunkt statt Sportplatz (E20) */
  place_is_meetpoint?: boolean
  place_lat: number
  place_lon: number
  creator_name: string
}

export type Participant = {
  user_id: string
  display_name: string
  photo_url: string | null
  status: 'in' | 'waiting' | 'out'
  message: string | null
  queued_at: Date
  /** Nach dem Termin bestaetigt (E22): da, nicht da, oder noch offen */
  attended?: boolean | null
}

export type CommentRow = {
  id: string
  /** Leer, wenn das Konto geloescht wurde. */
  user_id: string | null
  display_name: string
  photo_url: string | null
  body: string
  created_at: Date
}

/** Anzeigename fuer Autoren, deren Konto geloescht wurde. */
export const DELETED_ACCOUNT = 'Gelöschtes Konto'

export function newSlug(): string {
  return randomBytes(9).toString('base64url')
}

const WITH_PLACE = `
  select e.*, p.name as place_name, p.lat as place_lat, p.lon as place_lon,
         p.is_meetpoint as place_is_meetpoint,
         coalesce(u.display_name, '${DELETED_ACCOUNT}') as creator_name
    from event e
    join place p on p.id = e.place_id
    left join app_user u on u.id = e.creator_id
`

export async function getEvent(id: string): Promise<EventWithPlace | null> {
  return queryOne<EventWithPlace>(`${WITH_PLACE} where e.id = $1`, [id])
}

export async function getEventBySlug(slug: string): Promise<EventWithPlace | null> {
  return queryOne<EventWithPlace>(`${WITH_PLACE} where e.share_slug = $1`, [slug])
}

/** Kommende oeffentliche Events an einem Ort. */
export async function upcomingAtPlace(placeId: string): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `${WITH_PLACE} where e.place_id = $1 and e.visibility = 'public'
       and e.starts_at > now() - interval '3 hours'
     order by e.starts_at`,
    [placeId],
  )
}

/**
 * Vergangene Events an einem Ort.
 * KONZEPT.md E12: ein Event verschwindet nach dem Termin nicht. Es ist spaeter
 * der Beleg dafuer, dass der Platz genutzt wird.
 */
export async function pastAtPlace(placeId: string, limit = 10): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `${WITH_PLACE} where e.place_id = $1 and e.visibility = 'public'
       and e.starts_at <= now() - interval '3 hours'
     order by e.starts_at desc limit $2`,
    [placeId, limit],
  )
}

/** Die naechsten oeffentlichen Events ueberhaupt. Fuer die Startseite. */
export async function upcomingEvents(limit = 25): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `${WITH_PLACE} where e.visibility = 'public' and e.status = 'active'
       and p.hidden_at is null
       and e.starts_at > now() - interval '3 hours'
     order by e.starts_at limit $1`,
    [limit],
  )
}

/**
 * Kommende oeffentliche Termine in einem Rechteck, fuer "In deiner Naehe".
 * Die genaue Pruefung auf den Umkreis macht areas.ts.
 */
export async function upcomingInBBox(
  south: number,
  north: number,
  west: number,
  east: number,
  limit = 500,
): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `${WITH_PLACE} where e.visibility = 'public' and e.status = 'active'
       and p.hidden_at is null
       -- Nur laufende und kommende, zu vergangenen kann man nicht zusagen
       and e.starts_at + make_interval(mins => e.duration_min) > now()
       and p.lat between $1 and $2 and p.lon between $3 and $4
     order by e.starts_at limit $5`,
    [south, north, west, east, limit],
  )
}

/**
 * Zeitlich ueberschneidende Events am selben Ort.
 *
 * Grundlage der Konfliktanzeige aus KONZEPT.md E14. Es wird nichts gesperrt,
 * nur angezeigt. Die Sichtbarkeit geht ausdruecklich in beide Richtungen.
 */
export async function overlapping(
  placeId: string,
  startsAt: Date,
  durationMin: number,
  excludeEventId?: string,
): Promise<EventWithPlace[]> {
  return query<EventWithPlace>(
    `${WITH_PLACE}
      where e.place_id = $1
        and e.status = 'active'
        and e.visibility = 'public'
        and ($4::uuid is null or e.id <> $4::uuid)
        and e.starts_at < $2::timestamptz + make_interval(mins => $3::int)
        and e.starts_at + make_interval(mins => e.duration_min) > $2::timestamptz
      order by e.starts_at`,
    [placeId, startsAt, durationMin, excludeEventId ?? null],
  )
}

export async function participants(eventId: string): Promise<Participant[]> {
  return query<Participant>(
    `select r.user_id, u.display_name, u.photo_url, r.status, r.message, r.queued_at, r.attended
       from rsvp r join app_user u on u.id = r.user_id
      where r.event_id = $1 and r.status <> 'out'
      order by case r.status when 'in' then 0 else 1 end, r.queued_at`,
    [eventId],
  )
}

export async function myRsvp(eventId: string, userId: string): Promise<Participant | null> {
  return queryOne<Participant>(
    `select r.user_id, u.display_name, u.photo_url, r.status, r.message, r.queued_at
       from rsvp r join app_user u on u.id = r.user_id
      where r.event_id = $1 and r.user_id = $2`,
    [eventId, userId],
  )
}

export async function comments(eventId: string): Promise<CommentRow[]> {
  return query<CommentRow>(
    `select c.id, c.user_id, coalesce(u.display_name, '${DELETED_ACCOUNT}') as display_name,
            u.photo_url, c.body, c.created_at
       from comment c left join app_user u on u.id = c.user_id
      where c.event_id = $1 and c.deleted_at is null
      order by c.created_at`,
    [eventId],
  )
}

// ---------------------------------------------------------------------------
// Zusagen und Warteliste (KONZEPT.md E12)
// ---------------------------------------------------------------------------

/**
 * Zusagen. Ist das Limit erreicht, landet die Zusage auf der Warteliste.
 *
 * queued_at wird nur neu gesetzt, wenn jemand vorher abgesagt hatte. Wer nur
 * seine Nachricht aendert, behaelt seinen Platz in der Reihenfolge.
 */
export async function joinEvent(
  eventId: string,
  userId: string,
  message: string | null,
): Promise<'in' | 'waiting'> {
  const ev = await getEvent(eventId)
  if (!ev) throw new Error('Dieses Event gibt es nicht.')
  if (ev.status === 'cancelled') throw new Error('Dieses Event wurde abgesagt.')
  if (hasEnded(ev)) throw new Error('Dieser Termin ist schon vorbei.')

  const others = await queryOne<{ n: number }>(
    `select count(*)::int as n from rsvp
      where event_id = $1 and status = 'in' and user_id <> $2`,
    [eventId, userId],
  )
  const taken = others?.n ?? 0
  const full = ev.max_participants !== null && taken >= ev.max_participants
  const status: 'in' | 'waiting' = full ? 'waiting' : 'in'

  await exec(
    `insert into rsvp (event_id, user_id, status, message)
     values ($1, $2, $3, $4)
     on conflict (event_id, user_id) do update
       set status = excluded.status,
           message = excluded.message,
           updated_at = now(),
           queued_at = case when rsvp.status = 'out' then now() else rsvp.queued_at end`,
    [eventId, userId, status, message],
  )

  return status
}

/** Absagen. Danach rueckt automatisch von der Warteliste nach. */
export async function leaveEvent(eventId: string, userId: string): Promise<void> {
  await exec(
    `update rsvp set status = 'out', updated_at = now()
      where event_id = $1 and user_id = $2`,
    [eventId, userId],
  )
  await promoteFromWaitlist(eventId)
}

/**
 * Rueckt so viele Wartende nach, wie Plaetze frei sind, und benachrichtigt sie.
 *
 * KONZEPT.md E12: von Hand gepflegte Wartelisten werden nicht gepflegt. Wer
 * nachrueckt, muss es sofort erfahren, sonst erfaehrt er es zu spaet.
 */
export async function promoteFromWaitlist(eventId: string): Promise<number> {
  const ev = await getEvent(eventId)
  if (!ev || ev.status !== 'active' || ev.max_participants === null) return 0

  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from rsvp where event_id = $1 and status = 'in'`,
    [eventId],
  )
  const free = ev.max_participants - (row?.n ?? 0)
  if (free <= 0) return 0

  const promoted = await query<{ user_id: string; email: string; display_name: string }>(
    `update rsvp set status = 'in', updated_at = now()
      where id in (
        select id from rsvp
         where event_id = $1 and status = 'waiting'
         order by queued_at
         limit $2
      )
      returning user_id,
        (select email from app_user where id = rsvp.user_id) as email,
        (select display_name from app_user where id = rsvp.user_id) as display_name`,
    [eventId, free],
  )

  for (const p of promoted) {
    await notify(p.user_id, {
      kind: 'promoted',
      title: `Du bist dabei: ${eventTitle(ev)}`,
      body:
        `Es ist ein Platz frei geworden und du bist von der Warteliste nachgerückt. ` +
        `${ev.place_name}, ${formatFull(ev.starts_at)}. ` +
        `Wenn du doch nicht kannst, sag bitte ab, damit der Nächste nachrücken kann.`,
      url: `/events/${ev.id}`,
    })
  }

  return promoted.length
}

/** Ist der Termin schon zu Ende? */
export function hasEnded(
  ev: Pick<EventRow, 'starts_at' | 'duration_min'>,
  now: number = Date.now(),
): boolean {
  return new Date(ev.starts_at).getTime() + ev.duration_min * 60_000 < now
}

/**
 * Termine einer Person: selbst angelegt, zugesagt oder auf der Warteliste.
 * Kommende und gerade laufende, auch abgesagte, damit man die Absage sieht.
 */
export async function myEvents(
  userId: string,
): Promise<(EventWithPlace & { my_status: 'in' | 'waiting' | 'out' | null })[]> {
  return query(
    `select e.*, p.name as place_name, p.lat as place_lat, p.lon as place_lon,
            coalesce(u.display_name, '${DELETED_ACCOUNT}') as creator_name,
            r.status as my_status
       from event e
       join place p on p.id = e.place_id
       left join app_user u on u.id = e.creator_id
       left join rsvp r on r.event_id = e.id and r.user_id = $1
      where (e.creator_id = $1 or r.status in ('in', 'waiting'))
        and p.hidden_at is null
        and e.starts_at > now() - interval '3 hours'
      order by e.starts_at
      limit 100`,
    [userId],
  )
}

/** Adresse zum Teilen. Termine "nur mit Link" haben eine geheime (E6). */
export function sharePath(ev: Pick<EventRow, 'id' | 'visibility' | 'share_slug'>): string {
  return ev.visibility === 'link' ? `/e/${ev.share_slug}` : `/events/${ev.id}`
}

export function eventTitle(ev: Pick<EventRow, 'title' | 'activity'>): string {
  return ev.title?.trim() || ev.activity
}

/** Sagt ein Event ab und benachrichtigt alle, die zugesagt hatten. */
export async function cancelEvent(eventId: string, reason: string | null): Promise<void> {
  const ev = await getEvent(eventId)
  if (!ev) throw new Error('Dieses Event gibt es nicht.')

  await exec(`update event set status = 'cancelled', cancel_reason = $2 where id = $1`, [
    eventId,
    reason,
  ])

  const affected = await query<{ user_id: string }>(
    `select r.user_id from rsvp r where r.event_id = $1 and r.status <> 'out'`,
    [eventId],
  )

  for (const p of affected) {
    await notify(p.user_id, {
      kind: 'cancelled',
      title: `Abgesagt: ${eventTitle(ev)}`,
      body:
        `${eventTitle(ev)} am ${formatFull(ev.starts_at)} bei ${ev.place_name} fällt aus.` +
        (reason ? ` Begründung: ${reason}` : ''),
      url: `/events/${ev.id}`,
    })
  }
}

/** Zaehlt Zusagen und Warteliste. */
export async function counts(eventId: string): Promise<{ going: number; waiting: number }> {
  const row = await queryOne<{ going: number; waiting: number }>(
    `select
       count(*) filter (where status = 'in')::int as going,
       count(*) filter (where status = 'waiting')::int as waiting
     from rsvp where event_id = $1`,
    [eventId],
  )
  return row ?? { going: 0, waiting: 0 }
}
