import { exec, query } from './db'
import { activityKeyFromText, isActivityKey } from './activities'
import { upcomingInBBox, type EventWithPlace } from './events'

/**
 * Gegenden: Wo jemand Sport macht, etwa Zuhause und Arbeit (KONZEPT.md E19).
 *
 * Eine Gegend ist ein Punkt mit Umkreis fuer alle Sportarten und optional
 * einem groesseren Umkreis fuer Lieblingssportarten ("alles bis 5 km,
 * Fussball bis 20 km"). Auf dem Server wird daraus je ein oder zwei
 * Umkreis-Abos (E8), damit neue Termine eine Nachricht ausloesen.
 *
 * L4: Der Punkt ist selbst gewaehlt und wird auf zwei Nachkommastellen
 * gerundet (etwa 1 km). Es entsteht kein Bewegungsprofil.
 */

export type Area = {
  label: string
  lat: number
  lon: number
  radius_km: number
  favorites: string[]
  favorites_radius_km: number | null
}

export const MAX_AREAS = 5
export const MAX_RADIUS_KM = 50

/** Zwei Nachkommastellen, etwa 1 km. */
export function roundCoord(x: number): number {
  return Math.round(x * 100) / 100
}

function radius(v: unknown): number | null {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= MAX_RADIUS_KM ? n : null
}

/** Prueft die Gegenden aus der App. Rundet die Punkte. */
export function parseAreas(raw: unknown): { ok: true; areas: Area[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'Gegenden fehlen.' }
  if (raw.length > MAX_AREAS) return { ok: false, error: `Höchstens ${MAX_AREAS} Gegenden.` }
  const areas: Area[] = []
  for (const item of raw) {
    const a = (item ?? {}) as Record<string, unknown>
    const lat = Number(a.lat)
    const lon = Number(a.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return { ok: false, error: 'Ungültiger Ort.' }
    }
    const r = radius(a.radius_km)
    if (r === null) return { ok: false, error: `Der Umkreis muss zwischen 1 und ${MAX_RADIUS_KM} km liegen.` }
    const favorites = Array.isArray(a.favorites)
      ? [...new Set(a.favorites.map(String).filter(isActivityKey))].slice(0, 30)
      : []
    let favRadius = a.favorites_radius_km == null ? null : radius(a.favorites_radius_km)
    if (a.favorites_radius_km != null && favRadius === null) {
      return { ok: false, error: `Der Umkreis muss zwischen 1 und ${MAX_RADIUS_KM} km liegen.` }
    }
    // Ein kleinerer Umkreis fuer Lieblingssportarten waere wirkungslos
    if (favorites.length === 0 || favRadius === null || favRadius <= r) favRadius = null
    areas.push({
      label: String(a.label ?? '').trim().slice(0, 40) || 'Gegend',
      lat: roundCoord(lat),
      lon: roundCoord(lon),
      radius_km: r,
      favorites: favRadius ? favorites : [],
      favorites_radius_km: favRadius,
    })
  }
  return { ok: true, areas }
}

/** Entfernung in Metern (Haversine), wie in subscriptions.ts. */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

/**
 * Entfernung zum Punkt der Gegend, wenn der Termin in sie faellt, sonst null.
 * Unbekannte Aktivitaeten (Bierpong) zaehlen nur fuer den allgemeinen Umkreis.
 */
export function distanceIfInArea(
  area: Area,
  ev: { lat: number; lon: number; activityKey: string | null },
): number | null {
  const d = distanceM(area.lat, area.lon, ev.lat, ev.lon)
  if (d <= area.radius_km * 1000) return d
  if (
    area.favorites_radius_km !== null &&
    ev.activityKey !== null &&
    area.favorites.includes(ev.activityKey) &&
    d <= area.favorites_radius_km * 1000
  ) {
    return d
  }
  return null
}

/** Rechteck um alle Gegenden, mit dem jeweils groessten Umkreis. */
export function boundingBox(areas: Area[]) {
  let south = 90
  let north = -90
  let west = 180
  let east = -180
  for (const a of areas) {
    const km = Math.max(a.radius_km, a.favorites_radius_km ?? 0)
    const dLat = km / 111.32
    const dLon = km / (111.32 * Math.max(Math.cos((a.lat * Math.PI) / 180), 0.01))
    south = Math.min(south, a.lat - dLat)
    north = Math.max(north, a.lat + dLat)
    west = Math.min(west, a.lon - dLon)
    east = Math.max(east, a.lon + dLon)
  }
  return { south, north, west, east }
}

/** Kommende oeffentliche Termine in den Gegenden, mit Entfernung zur naechsten. */
export async function eventsInAreas(
  areas: Area[],
  limit = 100,
): Promise<(EventWithPlace & { distance_m: number })[]> {
  if (areas.length === 0) return []
  const box = boundingBox(areas)
  const candidates = await upcomingInBBox(box.south, box.north, box.west, box.east)
  const result: (EventWithPlace & { distance_m: number })[] = []
  for (const ev of candidates) {
    const where = { lat: ev.place_lat, lon: ev.place_lon, activityKey: activityKeyFromText(ev.activity) }
    let best: number | null = null
    for (const a of areas) {
      const d = distanceIfInArea(a, where)
      if (d !== null && (best === null || d < best)) best = d
    }
    if (best !== null) result.push({ ...ev, distance_m: Math.round(best) })
    if (result.length >= limit) break
  }
  return result
}

/**
 * Speichert die Gegenden einer Person als Umkreis-Abos. Ersetzt nur die
 * Abos aus der App, Abos der Webseite und gefolgte Orte bleiben.
 * Eine leere Liste heisst: keine Nachrichten mehr fuer Gegenden.
 */
export async function saveAppAreas(userId: string, areas: Area[]): Promise<void> {
  await exec(`delete from subscription where user_id = $1 and origin = 'app'`, [userId])
  for (const a of areas) {
    await exec(
      `insert into subscription (user_id, lat, lon, radius_m, activities, label, origin)
       values ($1, $2, $3, $4, '{}'::text[], $5, 'app')`,
      [userId, a.lat, a.lon, a.radius_km * 1000, a.label],
    )
    if (a.favorites_radius_km !== null && a.favorites.length > 0) {
      await exec(
        `insert into subscription (user_id, lat, lon, radius_m, activities, label, origin)
         values ($1, $2, $3, $4, $5::text[], $6, 'app')`,
        [userId, a.lat, a.lon, a.favorites_radius_km * 1000, a.favorites, a.label],
      )
    }
  }
}

/** Die gespeicherten Gegenden aus der App, zurueck in ihrer Form. */
export async function loadAppAreas(userId: string): Promise<Area[]> {
  const rows = await query<{
    label: string | null
    lat: number
    lon: number
    radius_m: number
    activities: string[]
  }>(
    `select label, lat, lon, radius_m, activities from subscription
      where user_id = $1 and origin = 'app' order by created_at, cardinality(activities)`,
    [userId],
  )
  const areas: Area[] = []
  for (const r of rows) {
    const label = r.label ?? 'Gegend'
    let area = areas.find((a) => a.label === label && a.lat === r.lat && a.lon === r.lon)
    if (!area) {
      area = { label, lat: r.lat, lon: r.lon, radius_km: 0, favorites: [], favorites_radius_km: null }
      areas.push(area)
    }
    if (r.activities.length === 0) area.radius_km = Math.round(r.radius_m / 1000)
    else {
      area.favorites = r.activities
      area.favorites_radius_km = Math.round(r.radius_m / 1000)
    }
  }
  return areas
}
