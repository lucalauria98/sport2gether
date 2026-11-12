import { NextResponse } from 'next/server'
import { accessLabel, activityLabel, featureLabel } from './activities'
import { counts, eventTitle, type EventWithPlace } from './events'

/** Hoechstzahl Orte je Antwort, wie bei der Webkarte. */
export const MAX_PLACES = 2000

/** Groesster erlaubter Kartenausschnitt in Grad (etwa 110 km). */
export const MAX_SPAN_DEG = 1

/** Fehler im gemeinsamen Format { "error": "..." }. */
export function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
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

/** Kurzform eines Termins in der Liste eines Ortes. */
export async function eventSummary(e: EventWithPlace) {
  const c = await counts(e.id)
  return {
    id: e.id,
    title: eventTitle(e),
    activity: e.activity,
    activity_label: activityLabel(e.activity),
    starts_at: isoDate(e.starts_at),
    going: c.going,
    max_participants: e.max_participants,
    status: e.status,
  }
}
