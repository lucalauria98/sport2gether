import { exec, query } from './db'
import { activityKeyFromText, categoryOf, isActivityKey, isCategoryKey } from './activities'
import { upcomingInBBox, type EventWithPlace } from './events'

/**
 * Gegenden: Wo jemand Sport macht, etwa Zuhause und Arbeit (KONZEPT.md E19).
 *
 * Eine Gegend ist ein Punkt mit Umkreis, fuer alle Sportarten oder nur fuer
 * ausgewaehlte ("nur Fussball und Tennis"). Auf dem Server wird daraus je
 * ein Umkreis-Abo (E8), damit neue Termine eine Nachricht ausloesen.
 * Geaendert am 2026-11-13: vorher gab es Lieblingssportarten mit groesserem
 * Umkreis, die braucht es nicht.
 *
 * L4: Der Punkt ist selbst gewaehlt und wird auf zwei Nachkommastellen
 * gerundet (etwa 1 km). Es entsteht kein Bewegungsprofil.
 */

export type Area = {
  label: string
  lat: number
  lon: number
  radius_km: number
  /** Ausgewaehlte Aktivitaeten (Schluessel aus activities.ts) */
  sports: string[]
  /** Ausgewaehlte Kategorien (E23). Beides leer: alles. */
  categories: string[]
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
    const sports = Array.isArray(a.sports)
      ? [...new Set(a.sports.map(String).filter(isActivityKey))].slice(0, 60)
      : []
    const categories = Array.isArray(a.categories)
      ? [...new Set(a.categories.map(String).filter(isCategoryKey))]
      : []
    areas.push({
      label: String(a.label ?? '').trim().slice(0, 40) || 'Gegend',
      lat: roundCoord(lat),
      lon: roundCoord(lon),
      radius_km: r,
      sports,
      categories,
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

/** Passt der Termin zur Auswahl der Gegend? Nichts gewaehlt heisst alles. */
export function matchesInterests(
  area: Pick<Area, 'sports' | 'categories'>,
  ev: { activityKey: string | null; category: string | null },
): boolean {
  if (area.sports.length === 0 && area.categories.length === 0) return true
  if (ev.activityKey !== null && area.sports.includes(ev.activityKey)) return true
  return ev.category !== null && area.categories.includes(ev.category)
}

/**
 * Entfernung zum Punkt der Gegend, wenn der Termin in sie faellt, sonst null.
 * Unbekannte Aktivitaeten (Bierpong) zaehlen ueber ihre Kategorie, ohne
 * Kategorie nur, wenn alles gewaehlt ist.
 */
export function distanceIfInArea(
  area: Area,
  ev: { lat: number; lon: number; activityKey: string | null; category?: string | null },
): number | null {
  const d = distanceM(area.lat, area.lon, ev.lat, ev.lon)
  if (d > area.radius_km * 1000) return null
  const category = ev.category ?? categoryOf(ev.activityKey)
  return matchesInterests(area, { activityKey: ev.activityKey, category }) ? d : null
}

/** Rechteck um alle Gegenden, mit dem jeweils groessten Umkreis. */
export function boundingBox(areas: Area[]) {
  let south = 90
  let north = -90
  let west = 180
  let east = -180
  for (const a of areas) {
    const km = a.radius_km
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
    const where = {
      lat: ev.place_lat,
      lon: ev.place_lon,
      activityKey: activityKeyFromText(ev.activity),
      category: ev.category ?? null,
    }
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
      `insert into subscription (user_id, lat, lon, radius_m, activities, categories, label, origin)
       values ($1, $2, $3, $4, $5::text[], $6::text[], $7, 'app')`,
      [userId, a.lat, a.lon, a.radius_km * 1000, a.sports, a.categories, a.label],
    )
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
    categories: string[]
  }>(
    `select label, lat, lon, radius_m, activities, categories from subscription
      where user_id = $1 and origin = 'app' order by created_at, cardinality(activities)`,
    [userId],
  )
  const areas: Area[] = []
  for (const r of rows) {
    const label = r.label ?? 'Gegend'
    // Aeltere Daten haben je Gegend ein zweites Abo fuer Lieblingssportarten,
    // das faellt weg (die Zeile ohne Sportarten kommt zuerst)
    if (areas.some((a) => a.label === label && a.lat === r.lat && a.lon === r.lon)) continue
    areas.push({
      label,
      lat: r.lat,
      lon: r.lon,
      radius_km: Math.round(r.radius_m / 1000),
      sports: r.activities,
      categories: r.categories ?? [],
    })
  }
  return areas
}
