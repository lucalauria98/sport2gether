import { NextResponse } from 'next/server'
import { accessLabel, activityKeyFromText, activityLabel, categoryLabel, categoryOf, featureLabel } from './activities'
import { audienceLabel, audienceProblem, personFacts } from './audience'
import { bearerToken, userFromToken, type User } from './auth'
import { canManage } from './event-write'
import { getPlace } from './places'
import { seriesInfo } from './series'
import { chatCount, chatOf, isChatMember, unreadCount } from './chat'
import { attendanceConfirmed, canConfirmAttendance, inAfterWindow, kudosGiven } from './trust'
import {
  counts,
  eventTitle,
  getEvent,
  hasEnded,
  myRsvp,
  participants,
  sharePath,
  type EventWithPlace,
} from './events'

/** Hoechstzahl Orte je Antwort, wie bei der Webkarte. */
export const MAX_PLACES = 2000

/** Groesster erlaubter Kartenausschnitt in Grad (etwa 110 km). */
export const MAX_SPAN_DEG = 1

/** Fehler im gemeinsamen Format { "error": "...", "field"?: "..." }. */
export function apiError(message: string, status: number, field?: string) {
  return NextResponse.json(field ? { error: message, field } : { error: message }, { status })
}

/** ISO 8601 ohne Millisekunden, damit Swifts .iso8601 es lesen kann. */
export function isoDate(d: Date | string): string {
  return new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type BBoxResult =
  | { ok: true; west: number; south: number; east: number; north: number }
  | { ok: false; status: number; message: string }

/** Liest bbox=west,south,east,north und begrenzt die Groesse. */
export function parseBBox(raw: string | null): BBoxResult {
  const parts = (raw ?? '').split(',').map((s) => (s.trim() === '' ? NaN : Number(s)))
  const invalid = { ok: false, status: 400, message: 'bbox fehlt oder ist ungültig' } as const
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return invalid
  const [west, south, east, north] = parts as [number, number, number, number]
  if (south > north || west > east || south < -90 || north > 90 || west < -180 || east > 180) {
    return invalid
  }
  if (north - south > MAX_SPAN_DEG || east - west > MAX_SPAN_DEG) {
    return { ok: false, status: 400, message: 'Ausschnitt zu groß. Bitte näher heranzoomen.' }
  }
  return { ok: true, west, south, east, north }
}

export function featureList(keys: string[]) {
  return keys.map((key) => ({ key, label: featureLabel(key) }))
}

export function accessInfo(key: string) {
  return { key, label: accessLabel(key) }
}

// ---------------------------------------------------------------------------
// Anmeldung in der App: Authorization: Bearer <token>
// ---------------------------------------------------------------------------

export const LOGIN_REQUIRED = 'Bitte melde dich an.'

/** Der angemeldete Nutzer der Anfrage oder null. Gesperrte Konten gelten als abgemeldet. */
export async function apiUser(request: Request): Promise<User | null> {
  return userFromToken(bearerToken(request.headers.get('authorization')))
}

/** Wie apiUser, aber ohne Anmeldung gleich die Antwort 401. */
export async function requireApiUser(request: Request): Promise<User | NextResponse> {
  const user = await apiUser(request)
  return user ?? apiError(LOGIN_REQUIRED, 401)
}

/** Liest einen JSON-Rumpf. Kein Objekt ergibt ein leeres Objekt. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {}
}

/** So sieht die App das eigene Konto. */
export function meJson(u: Pick<User, 'id' | 'email' | 'display_name' | 'gender' | 'birth_year'>) {
  return {
    id: u.id,
    email: u.email,
    display_name: u.display_name,
    // Freiwillig, nur fuer Termine mit Zielgruppe (E24), andere sehen es nicht
    gender: u.gender ?? null,
    birth_year: u.birth_year ?? null,
  }
}

/** Zielgruppe fuer die App: null ohne Einschraenkung (E24). */
function audienceJson(ev: EventWithPlace) {
  const a = { for_genders: ev.for_genders ?? null, min_age: ev.min_age ?? null, max_age: ev.max_age ?? null }
  const label = audienceLabel(a)
  return label ? { genders: a.for_genders ?? [], min_age: a.min_age, max_age: a.max_age, label } : null
}

/** Kategorie eines Termins (E23): gespeichert oder aus der Aktivitaet. */
function eventCategory(ev: EventWithPlace): string | null {
  return ev.category ?? categoryOf(activityKeyFromText(ev.activity))
}

// ---------------------------------------------------------------------------
// Termine
// ---------------------------------------------------------------------------

/** Kurzform eines Termins in der Liste eines Ortes. */
export async function eventSummary(e: EventWithPlace) {
  const c = await counts(e.id)
  return {
    id: e.id,
    title: eventTitle(e),
    activity: e.activity,
    activity_label: activityLabel(e.activity),
    category: eventCategory(e),
    category_label: eventCategory(e) ? categoryLabel(eventCategory(e)!) : null,
    starts_at: isoDate(e.starts_at),
    going: c.going,
    max_participants: e.max_participants,
    status: e.status,
    audience: audienceJson(e)?.label ?? null,
  }
}

/** Gruppenchat auf einen Blick: gehoert man dazu, wie viele, wie viele neu (E21). */
export async function chatInfo(ev: EventWithPlace, viewer: User | null) {
  const chat = chatOf(ev)
  const member = await isChatMember(ev, viewer?.id)
  return {
    member,
    series: chat.kind === 'series',
    count: await chatCount(chat),
    unread: member && viewer ? await unreadCount(viewer.id, chat) : 0,
  }
}

/**
 * Ein Termin mit allem, was die Terminseite braucht. Angemeldet kommen der
 * eigene Stand und die Namen der Teilnehmenden dazu, sonst sind sie null.
 */
export async function eventDetail(ev: EventWithPlace, viewer: User | null) {
  const c = await counts(ev.id)
  let mine: {
    my_status: string | null
    can_edit: boolean
    participants: unknown[]
    after: { can_confirm: boolean; confirmed: boolean }
  } = {
    my_status: null,
    can_edit: false,
    participants: [],
    after: { can_confirm: false, confirmed: false },
  }
  if (viewer) {
    const rsvp = await myRsvp(ev.id, viewer.id)
    const people = await participants(ev.id)
    // Nach dem Termin (E22): wer war da, Abzeichen untereinander
    const canConfirm = canConfirmAttendance(ev, viewer.id)
    const given = inAfterWindow(ev) ? await kudosGiven(ev.id, viewer.id) : new Map()
    const me = people.find((p) => p.user_id === viewer.id)
    const iCanPraise = inAfterWindow(ev) && me?.status === 'in' && me.attended !== false
    mine = {
      my_status: rsvp && rsvp.status !== 'out' ? rsvp.status : null,
      can_edit: canManage(ev, viewer),
      participants: people.map((p) => ({
        id: p.user_id,
        name: p.display_name,
        status: p.status,
        message: p.message,
        // Ob jemand da war, sieht nur, wer den Termin angelegt hat
        attended: canConfirm ? (p.attended ?? null) : null,
        can_kudos: iCanPraise && p.user_id !== viewer.id && p.status === 'in' && p.attended !== false,
        my_kudos: given.get(p.user_id) ?? [],
      })),
      after: { can_confirm: canConfirm, confirmed: canConfirm && (await attendanceConfirmed(ev.id)) },
    }
  }
  return {
    id: ev.id,
    title: eventTitle(ev),
    custom_title: ev.title,
    activity: ev.activity,
    activity_label: activityLabel(ev.activity),
    category: eventCategory(ev),
    category_label: eventCategory(ev) ? categoryLabel(eventCategory(ev)!) : null,
    // Zielgruppe (E24) und ob ich dazu passe. null: passt, oder nicht angemeldet
    audience: audienceJson(ev),
    audience_problem:
      viewer && audienceJson(ev) && ev.creator_id !== viewer.id
        ? audienceProblem(
            { for_genders: ev.for_genders ?? null, min_age: ev.min_age ?? null, max_age: ev.max_age ?? null },
            await personFacts(viewer.id),
          )
        : null,
    starts_at: isoDate(ev.starts_at),
    duration_min: ev.duration_min,
    description: ev.description,
    place: {
      id: ev.place_id,
      name: ev.place_name,
      lat: ev.place_lat,
      lon: ev.place_lon,
      meetpoint: ev.place_is_meetpoint ?? false,
    },
    visibility: ev.visibility,
    // Zum Teilen: Termine "nur mit Link" haben eine geheime Adresse
    share_path: sharePath(ev),
    creator: { id: ev.creator_id, name: ev.creator_name },
    going: c.going,
    max_participants: ev.max_participants,
    min_participants: ev.min_participants,
    waiting: c.waiting,
    status: ev.status,
    cancel_reason: ev.cancel_reason,
    ended: hasEnded(ev),
    series: await seriesInfo(ev.series_id),
    chat: await chatInfo(ev, viewer),
    signed_in: viewer !== null,
    ...mine,
  }
}

/**
 * Termin zur Id fuer die App. Unbekannt, ungueltig oder an einem
 * ausgeblendeten Ort: null (404).
 */
export async function findEvent(id: string): Promise<EventWithPlace | null> {
  if (!UUID_RE.test(id)) return null
  const ev = await getEvent(id)
  if (!ev) return null
  return (await getPlace(ev.place_id)) ? ev : null
}

export const EVENT_GONE = 'Diesen Termin gibt es nicht mehr.'
