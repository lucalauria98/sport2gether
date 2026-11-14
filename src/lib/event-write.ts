import { z } from 'zod'
import { exec, query, queryOne } from './db'
import {
  counts,
  eventTitle,
  getEvent,
  hasEnded,
  joinEvent,
  newSlug,
  overlapping,
  promoteFromWaitlist,
  type EventWithPlace,
} from './events'
import { fanOutNewEvent } from './fanout'
import { checkLimit } from './limits'
import { notify } from './notify'
import { getPlace } from './places'
import { formatFull } from './format'
import { parseRecurrence, startSeries, type Recurrence } from './series'
import { activityKeyFromText, categoryOf, isCategoryKey } from './activities'
import { audienceProblem, parseAudience, personFacts } from './audience'

/**
 * Termine anlegen und aendern. Webformular und App (/api/v1) laufen beide
 * hier durch, damit dieselben Pruefregeln gelten (KONZEPT.md Abschnitt 7,
 * Regel 2: Rechte und Regeln im eigenen Servercode).
 */

export type EventInput = {
  activity: string
  title: string | null
  description: string | null
  starts_at: Date
  duration_min: number
  max_participants: number | null
  min_participants: number | null
  visibility: 'public' | 'link'
  /** Kategorie (E23), aus der Aktivitaet oder ausdruecklich gewaehlt */
  category: string | null
  /** Zielgruppe (E24), leer heisst fuer alle */
  for_genders: string[] | null
  min_age: number | null
  max_age: number | null
}

/** Fehler mit Feldbezug, damit die App ihn am richtigen Feld zeigen kann. */
export type WriteError = { ok: false; error: string; field?: string; status?: number }

const between = (what: string, min: number, max: number) =>
  `${what} muss zwischen ${min} und ${max} liegen.`

const inputSchema = z.object({
  activity: z.string().trim().min(2, 'Was wollt ihr machen?').max(60, 'Die Aktivität ist zu lang.'),
  title: z.string().trim().max(120, 'Die Überschrift ist zu lang.').optional(),
  description: z.string().trim().max(2000, 'Die Hinweise sind zu lang.').optional(),
  starts_at: z.string().min(1, 'Wann geht es los?'),
  duration_min: z.coerce
    .number({ error: 'Wie lange dauert es?' })
    .int('Die Dauer bitte in ganzen Minuten.')
    .min(15, 'Ein Termin dauert mindestens 15 Minuten.')
    .max(600, 'Ein Termin dauert höchstens 10 Stunden.'),
  max_participants: z.coerce
    .number({ error: 'Höchstens: bitte eine Zahl.' })
    .int('Höchstens: bitte eine ganze Zahl.')
    .min(2, between('Höchstens', 2, 200))
    .max(200, between('Höchstens', 2, 200))
    .optional(),
  min_participants: z.coerce
    .number({ error: 'Wunschzahl: bitte eine Zahl.' })
    .int('Wunschzahl: bitte eine ganze Zahl.')
    .min(2, between('Die Wunschzahl', 2, 200))
    .max(200, between('Die Wunschzahl', 2, 200))
    .optional(),
  visibility: z.enum(['public', 'link'], 'Ungültige Sichtbarkeit.'),
})

/** Leere Werte (auch null aus JSON) gelten als nicht angegeben. */
function clean(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined
  const s = String(v).trim()
  return s === '' ? undefined : s
}

/**
 * Prueft die Eingaben fuer einen Termin. Nimmt Formularwerte (Strings) und
 * JSON (Zahlen, null) gleichermassen.
 */
export function parseEventInput(
  raw: Record<string, unknown>,
  now: number = Date.now(),
): { ok: true; data: EventInput } | WriteError {
  const parsed = inputSchema.safeParse({
    activity: String(raw.activity ?? ''),
    title: clean(raw.title),
    description: clean(raw.description),
    starts_at: clean(raw.starts_at) ?? '',
    duration_min: clean(raw.duration_min) ?? 90,
    max_participants: clean(raw.max_participants),
    min_participants: clean(raw.min_participants),
    visibility: clean(raw.visibility) ?? 'public',
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      ok: false,
      error: issue?.message ?? 'Bitte prüfe deine Eingaben.',
      field: issue?.path[0]?.toString(),
    }
  }
  const d = parsed.data

  const startsAt = new Date(d.starts_at)
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, error: 'Der Zeitpunkt ist ungültig.', field: 'starts_at' }
  }
  if (startsAt.getTime() < now - 60_000) {
    return { ok: false, error: 'Der Zeitpunkt liegt in der Vergangenheit.', field: 'starts_at' }
  }
  if (d.min_participants && d.max_participants && d.min_participants > d.max_participants) {
    return {
      ok: false,
      error: 'Die Wunschzahl kann nicht größer sein als die Höchstzahl.',
      field: 'min_participants',
    }
  }

  // Kategorie: ausdruecklich gewaehlt, sonst aus der Aktivitaet (E23)
  const chosen = clean(raw.category)
  if (chosen !== undefined && !isCategoryKey(chosen)) {
    return { ok: false, error: 'Unbekannte Kategorie.', field: 'category' }
  }
  const category = chosen ?? categoryOf(activityKeyFromText(d.activity))

  const audience = parseAudience(raw)
  if (!audience.ok) return audience

  return {
    ok: true,
    data: {
      activity: d.activity,
      title: d.title ?? null,
      description: d.description ?? null,
      starts_at: startsAt,
      duration_min: d.duration_min,
      max_participants: d.max_participants ?? null,
      min_participants: d.min_participants ?? null,
      visibility: d.visibility,
      category,
      ...audience.audience,
    },
  }
}

export type CreateResult =
  | { ok: true; id: string }
  | WriteError
  | { ok: false; conflicts: EventWithPlace[] }

/**
 * Legt einen Termin an. Wer ihn anlegt, ist selbst dabei.
 *
 * Konfliktanzeige statt Sperre (KONZEPT.md E14 und Leitsatz L1): Ohne force
 * kommen ueberschneidende Termine zurueck, damit man sich anschliessen kann.
 * Mit force wird trotzdem angelegt.
 */
export async function createEvent(
  user: { id: string; is_admin: boolean },
  placeId: string,
  raw: Record<string, unknown>,
  force: boolean,
  /**
   * Wiederholung (E13) wie im Kalender, ungeprueft:
   * { freq: 'weekly', every: 1, weekdays: [1, 2], month_rule, until }. null: einmalig.
   */
  recurrenceRaw: unknown = null,
): Promise<CreateResult> {
  const place = z.uuid().safeParse(placeId).success ? await getPlace(placeId) : null
  if (!place) return { ok: false, error: 'Diesen Ort gibt es nicht mehr.', field: 'place_id' }

  const parsed = parseEventInput(raw)
  if (!parsed.ok) return parsed
  const d = parsed.data

  let recurrence: Recurrence | null = null
  if (recurrenceRaw !== null && recurrenceRaw !== undefined) {
    const parsedRec = parseRecurrence(recurrenceRaw, d.starts_at)
    if (!parsedRec.ok) return { ok: false, error: parsedRec.error, field: 'recurrence' }
    recurrence = parsedRec.recurrence
  }

  if (!force) {
    const conflicts = await overlapping(place.id, d.starts_at, d.duration_min)
    if (conflicts.length > 0) return { ok: false, conflicts }
  }

  // Wer anlegt, ist dabei, muss also selbst zur Zielgruppe passen (E24)
  const ownProblem = audienceProblem(d, await personFacts(user.id))
  if (ownProblem) {
    return { ok: false, error: `Du selbst passt nicht zur Zielgruppe: ${ownProblem}`, field: 'audience' }
  }

  const limit = await checkLimit(user, 'event')
  if (limit) return { ok: false, error: limit, status: 429 }

  const row = await queryOne<{ id: string }>(
    `insert into event
       (place_id, creator_id, activity, title, description, starts_at, duration_min,
        max_participants, min_participants, visibility, share_slug,
        category, for_genders, min_age, max_age)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::text[],$14,$15)
     returning id`,
    [
      place.id,
      user.id,
      d.activity,
      d.title,
      d.description,
      d.starts_at,
      d.duration_min,
      d.max_participants,
      d.min_participants,
      d.visibility,
      newSlug(),
      d.category,
      d.for_genders,
      d.min_age,
      d.max_age,
    ],
  )

  await joinEvent(row!.id, user.id, null)
  // Serie: dieser Termin ist der erste, der naechste entsteht gleich mit
  if (recurrence) await startSeries(row!.id, recurrence)
  // Abonnenten des Orts und des Umkreises sowie alle, die dem Ersteller
  // folgen, erfahren davon. Nur bei oeffentlichen Terminen.
  await fanOutNewEvent(row!.id)

  return { ok: true, id: row!.id }
}

/** Nur wer angelegt hat (oder ein Admin) darf aendern und absagen. */
export function canManage(
  ev: { creator_id: string | null },
  user: { id: string; is_admin: boolean },
): boolean {
  return ev.creator_id === user.id || user.is_admin
}

/** Die gespeicherten Werte eines Termins in der Form der Eingabe. */
function currentValues(ev: EventWithPlace): Record<string, unknown> {
  return {
    activity: ev.activity,
    title: ev.title,
    description: ev.description,
    starts_at: new Date(ev.starts_at).toISOString(),
    duration_min: ev.duration_min,
    max_participants: ev.max_participants,
    min_participants: ev.min_participants,
    visibility: ev.visibility,
    category: ev.category ?? null,
    for_genders: ev.for_genders ?? null,
    min_age: ev.min_age ?? null,
    max_age: ev.max_age ?? null,
  }
}

/**
 * Aendert einen Termin. Nicht angegebene Felder bleiben, null leert ein
 * freiwilliges Feld. Aendert sich die Zeit, erfahren es alle, die dabei sind
 * oder warten. Wird die Hoechstzahl groesser, rueckt die Warteliste nach.
 */
export async function updateEvent(
  user: { id: string; is_admin: boolean },
  eventId: string,
  raw: Record<string, unknown>,
): Promise<{ ok: true } | WriteError> {
  const ev = await getEvent(eventId)
  if (!ev) return { ok: false, error: 'Diesen Termin gibt es nicht mehr.', status: 404 }
  if (!canManage(ev, user)) {
    return { ok: false, error: 'Nur wer den Termin angelegt hat, kann ihn ändern.', status: 403 }
  }
  if (ev.status === 'cancelled') return { ok: false, error: 'Dieser Termin wurde abgesagt.' }
  if (hasEnded(ev)) return { ok: false, error: 'Dieser Termin ist schon vorbei.' }

  const parsed = parseEventInput({ ...currentValues(ev), ...raw })
  if (!parsed.ok) return parsed
  const d = parsed.data

  const { going } = await counts(ev.id)
  if (d.max_participants !== null && d.max_participants < going) {
    return {
      ok: false,
      error: `Es haben schon ${going} zugesagt. Die Höchstzahl kann nicht darunter liegen.`,
      field: 'max_participants',
    }
  }

  await exec(
    `update event set activity = $2, title = $3, description = $4, starts_at = $5,
            duration_min = $6, max_participants = $7, min_participants = $8, visibility = $9,
            category = $10, for_genders = $11::text[], min_age = $12, max_age = $13
      where id = $1`,
    [
      ev.id,
      d.activity,
      d.title,
      d.description,
      d.starts_at,
      d.duration_min,
      d.max_participants,
      d.min_participants,
      d.visibility,
      d.category,
      d.for_genders,
      d.min_age,
      d.max_age,
    ],
  )

  await promoteFromWaitlist(ev.id)

  const timeChanged =
    new Date(ev.starts_at).getTime() !== d.starts_at.getTime() ||
    ev.duration_min !== d.duration_min
  if (timeChanged) {
    const title = eventTitle({ title: d.title, activity: d.activity })
    const people = await query<{ user_id: string }>(
      `select user_id from rsvp where event_id = $1 and status <> 'out' and user_id <> $2`,
      [ev.id, user.id],
    )
    for (const p of people) {
      await notify(p.user_id, {
        kind: 'changed',
        title: `Neue Zeit: ${title}`,
        body:
          `${title} bei ${ev.place_name} ist jetzt am ${formatFull(d.starts_at)}, ` +
          `${d.duration_min} Minuten. Wenn du dann nicht kannst, sag bitte ab.`,
        url: `/events/${ev.id}`,
        actorId: user.id,
      })
    }
  }

  return { ok: true }
}

// ---------------------------------------------------------------------------
// Treffpunkte (KONZEPT.md E20)
// ---------------------------------------------------------------------------

/**
 * Legt einen Treffpunkt an: einen Punkt mit Namen fuer genau die Termine, die
 * dort stattfinden. Er ist kein Sportplatz und taucht weder auf der Karte
 * aller Orte noch in der Suche auf.
 */
export async function createMeetpoint(
  userId: string,
  raw: unknown,
): Promise<{ ok: true; id: string } | WriteError> {
  const m = (raw ?? {}) as Record<string, unknown>
  const label = String(m.label ?? '').trim()
  const lat = Number(m.lat)
  const lon = Number(m.lon)
  if (label.length < 2) {
    return { ok: false, error: 'Wie heißt der Treffpunkt? Zum Beispiel „Wiese am Weiher“.', field: 'meetpoint' }
  }
  if (label.length > 80) return { ok: false, error: 'Der Name des Treffpunkts ist zu lang.', field: 'meetpoint' }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return { ok: false, error: 'Ungültiger Treffpunkt.', field: 'meetpoint' }
  }
  const row = await queryOne<{ id: string }>(
    `insert into place (name, lat, lon, source, features, created_by, is_meetpoint)
     values ($1, $2, $3, 'user', '{}'::text[], $4, true) returning id`,
    [label, lat, lon, userId],
  )
  return { ok: true, id: row!.id }
}

/** Raeumt einen Treffpunkt weg, an dem doch kein Termin entstanden ist. */
export async function deleteUnusedMeetpoint(placeId: string): Promise<void> {
  await exec(
    `delete from place where id = $1 and is_meetpoint
       and not exists (select 1 from event where place_id = $1)`,
    [placeId],
  )
}
