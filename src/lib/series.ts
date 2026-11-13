import { after } from 'next/server'
import { exec, query, queryOne } from './db'
import { cancelEvent, eventTitle, joinEvent, newSlug, sharePath, type EventRow } from './events'
import { notify } from './notify'

/**
 * Serientermine (KONZEPT.md E13).
 *
 * - Eine Serie erzeugt immer nur die naechsten zwei Termine im Voraus.
 * - Jeder Termin ist ein normales Event mit eigener Zusagenliste (E11, E12).
 * - Einzelnen Termin absagen und Serie beenden sind getrennte Aktionen.
 * - Selbstpause: zwei Termine hintereinander ohne Zusagen (ausser der Person,
 *   die die Serie angelegt hat), dann pausiert die Serie und neue Termine
 *   entstehen nicht mehr. Ein Tipp startet sie wieder.
 *
 * Es gibt keinen Zeitplaner beim Anbieter (KONZEPT.md Abschnitt 7). Termine
 * entstehen beim Anlegen und danach nebenbei bei Anfragen, hoechstens alle
 * zehn Minuten je Serverprozess (maybeRefreshSeries).
 *
 * Noch nicht gebaut: Erinnerung zwei Tage vorher, Aenderung der ganzen Serie.
 */

export type SeriesRow = {
  id: string
  place_id: string
  creator_id: string | null
  activity: string
  title: string | null
  description: string | null
  first_starts_at: Date
  time_zone: string
  interval_weeks: number
  duration_min: number
  max_participants: number | null
  min_participants: number | null
  status: 'active' | 'paused' | 'ended'
  visibility: 'public' | 'link'
  /** ISO-Wochentage (1 Montag bis 7 Sonntag), leer: nur der des ersten Termins */
  weekdays: number[] | null
  resumed_at: Date | null
  created_at: Date
}

/** Wie viele Termine im Voraus bestehen (E13). */
export const AHEAD = 2

// ---------------------------------------------------------------------------
// Zeit: gleiche Uhrzeit in der Ortszeit, auch ueber die Zeitumstellung
// ---------------------------------------------------------------------------

type Parts = { y: number; m: number; d: number; h: number; mi: number }

function zoned(date: Date, tz: string): Parts {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]))
  return { y: +p.year!, m: +p.month!, d: +p.day!, h: +p.hour!, mi: +p.minute! }
}

/** Abstand der Zeitzone zu UTC in Millisekunden, zu diesem Zeitpunkt. */
function offsetMs(date: Date, tz: string): number {
  const p = zoned(date, tz)
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(date.getTime() / 60_000) * 60_000
}

/** Ortszeit in einer Zeitzone als Zeitpunkt. */
export function zonedToUtc(p: Parts, tz: string): Date {
  const guess = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
  let t = guess - offsetMs(new Date(guess), tz)
  t = guess - offsetMs(new Date(t), tz)
  return new Date(t)
}

/** ISO-Wochentag (1 Montag bis 7 Sonntag) eines Zeitpunkts in der Zeitzone. */
export function isoWeekday(date: Date, tz: string): number {
  const p = zoned(date, tz)
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
  return d === 0 ? 7 : d
}

type Timing = Pick<SeriesRow, 'first_starts_at' | 'interval_weeks' | 'time_zone'> & {
  weekdays?: number[] | null
}

/** Die Wochentage der Serie, sortiert. Der des ersten Termins ist immer dabei. */
export function seriesDays(s: Timing): number[] {
  const first = isoWeekday(new Date(s.first_starts_at), s.time_zone)
  return [...new Set([first, ...(s.weekdays ?? [])])].sort((a, b) => a - b)
}

/**
 * Beginn des k-ten Termins einer Serie (k ab 0, 0 ist der erste Termin).
 *
 * Die Termine sind alle gewaehlten Wochentage, ab dem ersten Termin, in jeder
 * (bei interval_weeks 2 jeder zweiten) Woche, immer zur gleichen Ortszeit. In
 * der ersten Woche fehlen die Tage vor dem ersten Termin.
 */
export function occurrence(s: Timing, k: number): Date {
  const p = zoned(new Date(s.first_starts_at), s.time_zone)
  const days = seriesDays(s)
  const n = days.length
  const first = isoWeekday(new Date(s.first_starts_at), s.time_zone)
  const j0 = days.indexOf(first)
  const inFirstWeek = n - j0
  let week: number
  let weekday: number
  if (k < inFirstWeek) {
    week = 0
    weekday = days[j0 + k]!
  } else {
    const rest = k - inFirstWeek
    week = 1 + Math.floor(rest / n)
    weekday = days[rest % n]!
  }
  // Vom Montag der ersten Woche aus zaehlen
  const offset = week * 7 * s.interval_weeks + (weekday - first)
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d + offset))
  return zonedToUtc(
    { y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate(), h: p.h, mi: p.mi },
    s.time_zone,
  )
}

const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

function joinGerman(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`
}

/** "Jeden Dienstag", "Jeden zweiten Dienstag", "Jeden Montag und Mittwoch", "Jeden Tag" */
export function seriesDaysLabel(s: Timing): string {
  const days = seriesDays(s)
  const names = joinGerman(days.map((d) => WEEKDAY_NAMES[d - 1]!))
  if (s.interval_weeks === 2) {
    if (days.length === 1) return `Jeden zweiten ${names}`
    return days.length === 7 ? 'Jeden Tag, alle zwei Wochen' : `Alle zwei Wochen ${names}`
  }
  return days.length === 7 ? 'Jeden Tag' : `Jeden ${names}`
}

/** "Jeden Dienstag um 18:00", "Jeden Montag und Mittwoch um 18:00" */
export function seriesLabel(s: Timing): string {
  const time = new Intl.DateTimeFormat('de-DE', {
    timeZone: s.time_zone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(s.first_starts_at))
  return `${seriesDaysLabel(s)} um ${time}`
}

/** Wie viele Termine im Voraus feststehen: zwei, bei mehr Wochentagen eine Woche. */
function aheadOf(s: Timing): number {
  return Math.max(AHEAD, seriesDays(s).length)
}

/**
 * Wochentage beim Anlegen pruefen. Ergibt die Liste fuer die Datenbank (null
 * bei nur einem Tag) oder einen Fehler. Der Tag des ersten Termins muss dabei
 * sein, sonst waere der erste Termin nicht Teil der Serie.
 */
export function parseWeekdays(
  raw: unknown,
  startsAt: Date,
  tz = DEFAULT_TZ,
): { ok: true; weekdays: number[] | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, weekdays: null }
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 7 || !raw.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) {
    return { ok: false, error: 'Bitte wähle die Wochentage von Montag bis Sonntag.' }
  }
  const days = [...new Set(raw as number[])].sort((a, b) => a - b)
  if (!days.includes(isoWeekday(startsAt, tz))) {
    return { ok: false, error: 'Der Wochentag des ersten Termins muss dabei sein.' }
  }
  return { ok: true, weekdays: days.length === 1 ? null : days }
}

export const DEFAULT_TZ = 'Europe/Berlin'

// ---------------------------------------------------------------------------
// Anlegen, Termine erzeugen, pausieren, beenden
// ---------------------------------------------------------------------------

export async function getSeries(id: string): Promise<SeriesRow | null> {
  return queryOne<SeriesRow>('select * from series where id = $1', [id])
}

/**
 * Macht aus einem gerade angelegten Termin den ersten einer Serie und
 * erzeugt den naechsten.
 */
export async function startSeries(
  eventId: string,
  intervalWeeks: 1 | 2,
  weekdays: number[] | null = null,
): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `insert into series (place_id, creator_id, activity, title, description, first_starts_at,
                         interval_weeks, duration_min, max_participants, min_participants, visibility,
                         weekdays)
     select place_id, creator_id, activity, title, description, starts_at,
            $2, duration_min, max_participants, min_participants, visibility, $3::integer[]
       from event where id = $1
     returning id`,
    [eventId, intervalWeeks, weekdays],
  )
  await exec('update event set series_id = $2, series_index = 0 where id = $1', [eventId, row!.id])
  await ensureUpcoming(row!.id)
  return row!.id
}

/**
 * Sorgt dafuer, dass die naechsten zwei Termine bestehen, und pausiert die
 * Serie, wenn zwei Termine hintereinander niemand zugesagt hat. Wiederholbar.
 * Gibt die Zahl neu erzeugter Termine zurueck.
 */
export async function ensureUpcoming(seriesId: string, now: Date = new Date()): Promise<number> {
  const s = await getSeries(seriesId)
  if (!s || s.status !== 'active' || !s.creator_id) return 0

  if (await shouldPause(s, now)) {
    await pause(s, now)
    return 0
  }

  const periodMs = 7 * 86_400_000 * s.interval_weeks
  const days = seriesDays(s)
  const n = days.length
  const inFirstWeek = n - days.indexOf(isoWeekday(new Date(s.first_starts_at), s.time_zone))
  const want = aheadOf(s)
  // Ab ungefaehr jetzt suchen, nicht ab dem ersten Termin vor Jahren:
  // eine Woche (Periode) vor jetzt, deren erster Termin hat diesen Index
  const periods = Math.floor((now.getTime() - new Date(s.first_starts_at).getTime()) / periodMs) - 1
  let k = periods <= 0 ? 0 : inFirstWeek + (periods - 1) * n
  let ahead = 0
  let created = 0
  for (let guard = 0; ahead < want && guard < want + 3 * n + 4; guard++, k++) {
    const startsAt = occurrence(s, k)
    if (startsAt.getTime() <= now.getTime()) continue
    ahead++
    const row = await queryOne<{ id: string }>(
      `insert into event
         (place_id, creator_id, activity, title, description, starts_at, duration_min,
          max_participants, min_participants, visibility, share_slug, series_id, series_index)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$13,$10,$11,$12)
       on conflict (series_id, series_index) where series_id is not null do nothing
       returning id`,
      [
        s.place_id,
        s.creator_id,
        s.activity,
        s.title,
        s.description,
        startsAt,
        s.duration_min,
        s.max_participants,
        s.min_participants,
        newSlug(),
        s.id,
        k,
        s.visibility,
      ],
    )
    if (row) {
      // Wer die Serie angelegt hat, ist bei jedem Termin dabei
      await joinEvent(row.id, s.creator_id, null)
      created++
    }
  }
  return created
}

/** Zwei zuletzt vergangene Termine (seit dem Neustart) ohne andere Zusagen? */
async function shouldPause(s: SeriesRow, now: Date): Promise<boolean> {
  const rows = await query<{ others: number }>(
    `select (select count(*)::int from rsvp r
              where r.event_id = e.id and r.status = 'in'
                and r.user_id is distinct from $2) as others
       from event e
      where e.series_id = $1 and e.status = 'active'
        and e.starts_at + make_interval(mins => e.duration_min) < $3
        and ($4::timestamptz is null or e.starts_at > $4::timestamptz)
      order by e.starts_at desc
      limit 2`,
    [s.id, s.creator_id, now, s.resumed_at],
  )
  return rows.length === 2 && rows.every((r) => r.others === 0)
}

/**
 * Selbstpause (E13): Serie haelt an, kuenftige Termine ohne andere Zusagen
 * verschwinden. Hat jemand schon zugesagt, bleibt sein Termin stehen.
 */
async function pause(s: SeriesRow, now: Date): Promise<void> {
  await exec(`update series set status = 'paused' where id = $1`, [s.id])
  await exec(
    `delete from event e
      where e.series_id = $1 and e.starts_at > $3
        and not exists (select 1 from rsvp r where r.event_id = e.id
                          and r.status <> 'out' and r.user_id is distinct from $2)`,
    [s.id, s.creator_id, now],
  )
  if (s.creator_id) {
    const title = eventTitle(s)
    await notify(s.creator_id, {
      kind: 'series_paused',
      title: `Pausiert: ${title}`,
      body:
        `Bei den letzten zwei Terminen von „${title}“ hat niemand zugesagt. Die Serie ist ` +
        `deshalb pausiert und steht nicht mehr auf der Karte. Du kannst sie mit einem Tipp wieder starten.`,
    })
  }
}

/** Nach einer Pause wieder starten. Zaehlt fuer die Pause nur neue Termine. */
export async function resumeSeries(seriesId: string): Promise<void> {
  await exec(
    `update series set status = 'active', resumed_at = now() where id = $1 and status = 'paused'`,
    [seriesId],
  )
  await ensureUpcoming(seriesId)
}

/**
 * Serie beenden: keine neuen Termine mehr, kuenftige werden abgesagt und alle
 * Zugesagten benachrichtigt. Vergangene bleiben stehen.
 */
export async function endSeries(seriesId: string, now: Date = new Date()): Promise<void> {
  await exec(`update series set status = 'ended' where id = $1`, [seriesId])
  const future = await query<{ id: string }>(
    `select id from event where series_id = $1 and status = 'active' and starts_at > $2`,
    [seriesId, now],
  )
  for (const e of future) await cancelEvent(e.id, 'Die Serie wurde beendet.')
}

/** Alle aktiven Serien auffrischen. */
export async function refreshAllSeries(now: Date = new Date()): Promise<number> {
  const rows = await query<{ id: string }>(`select id from series where status = 'active'`)
  let created = 0
  for (const r of rows) created += await ensureUpcoming(r.id, now)
  return created
}

const REFRESH_INTERVAL_MS = 10 * 60_000
let lastRefresh = 0

/**
 * Hoechstens alle zehn Minuten je Serverprozess, nach der Antwort. Ein Fehler
 * wird nur protokolliert und bricht die Anfrage nie ab.
 */
export function maybeRefreshSeries(now: number = Date.now()): void {
  if (now - lastRefresh < REFRESH_INTERVAL_MS) return
  lastRefresh = now
  const run = () =>
    refreshAllSeries().catch((err) => console.error('Serien auffrischen fehlgeschlagen:', err))
  try {
    after(run)
  } catch {
    void run()
  }
}

/** Feste Adresse einer Serie, Ziel der QR-Codes auf Aushaengen (E17). */
export function seriesPath(seriesId: string): string {
  return `/serie/${seriesId}`
}

/**
 * Wohin die feste Adresse fuehrt: zum laufenden oder naechsten Termin, der
 * nicht abgesagt ist. Gibt es keinen mehr (beendet, pausiert), zum letzten,
 * der dann selbst sagt, was los ist. Unbekannte Serie: null.
 */
export async function seriesTarget(seriesId: string, now: Date = new Date()): Promise<string | null> {
  if (!(await getSeries(seriesId))) return null
  await ensureUpcoming(seriesId, now)
  type Target = Pick<EventRow, 'id' | 'visibility' | 'share_slug'>
  const next = await queryOne<Target>(
    `select id, visibility, share_slug from event
      where series_id = $1 and status = 'active'
        and starts_at + make_interval(mins => duration_min) > $2
      order by starts_at
      limit 1`,
    [seriesId, now],
  )
  const target =
    next ??
    (await queryOne<Target>(
      `select id, visibility, share_slug from event where series_id = $1 order by starts_at desc limit 1`,
      [seriesId],
    ))
  return target ? sharePath(target) : null
}

/** Was die App zur Serie eines Termins braucht. */
export async function seriesInfo(seriesId: string | null) {
  if (!seriesId) return null
  const s = await getSeries(seriesId)
  if (!s) return null
  return {
    id: s.id,
    interval_weeks: s.interval_weeks,
    status: s.status,
    label: seriesLabel(s),
    days_label: seriesDaysLabel(s),
    weekdays: seriesDays(s),
    share_path: seriesPath(s.id),
  }
}
