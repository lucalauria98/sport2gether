import { query, queryOne } from './db'
import type { PlaceDetails } from './activities'

export type Place = {
  id: string
  name: string
  lat: number
  lon: number
  source: 'osm' | 'user'
  osm_type: string | null
  osm_id: string | null
  features: string[]
  description: string | null
  street: string | null
  details: PlaceDetails
  /** Stueckzahl je Ausstattung, etwa {"tennis": 11} */
  feature_counts: Record<string, number>
  /** GeoJSON-Polygon des Gelaendes, nur bei Anlagen aus OSM-Flaechen */
  outline: { type: 'Polygon'; coordinates: number[][][] } | null
  /** 'public' | 'school' | 'club' | 'commercial' */
  access_level: string
  import_area: string | null
  is_paid: boolean
  /** Frei gewaehlter Treffpunkt (E20), kein Sportplatz */
  is_meetpoint: boolean
  operator_url: string | null
  created_by: string | null
  hidden_at: Date | null
  created_at: Date
}

export type PlacePin = {
  id: string
  name: string
  lat: number
  lon: number
  features: string[]
  feature_counts: Record<string, number>
  access_level: string
  is_paid: boolean
  upcoming: number
}

export type Outline = {
  id: string
  name: string
  features: string[]
  outline: { type: 'Polygon'; coordinates: number[][][] }
}

export type MemberPin = {
  place_id: string
  place_name: string
  feature: string
  lat: number
  lon: number
}

/** Umrisse von Anlagen im Kartenausschnitt. Nur beim Heranzoomen gefragt. */
export async function outlinesInBBox(
  west: number,
  south: number,
  east: number,
  north: number,
  access: string[] = [],
): Promise<Outline[]> {
  const params: unknown[] = [south, north, west, east]
  let filter = ''
  if (access.length > 0) {
    params.push(access)
    filter = ` and access_level = any($${params.length}::text[])`
  }
  return query<Outline>(
    `select id, name, features, outline
       from place
      where hidden_at is null and outline is not null
        and lat between $1 and $2 and lon between $3 and $4
        ${filter}
      limit 300`,
    params,
  )
}

/**
 * Einzelobjekte von Sammelorten im Kartenausschnitt, damit man beim
 * Heranzoomen sieht, wo auf dem Gelaende der Fussballplatz steht.
 * Orte aus genau einem Objekt liefern nichts, ihr Punkt ist der Ort selbst.
 */
export async function membersInBBox(
  west: number,
  south: number,
  east: number,
  north: number,
  features: string[] = [],
  access: string[] = [],
): Promise<MemberPin[]> {
  const params: unknown[] = [south, north, west, east]
  let filter = ''
  if (features.length > 0) {
    params.push(features)
    filter += ` and m.feature = any($${params.length}::text[])`
  }
  if (access.length > 0) {
    params.push(access)
    filter += ` and p.access_level = any($${params.length}::text[])`
  }
  return query<MemberPin>(
    `select m.place_id, p.name as place_name, m.feature, m.lat, m.lon
       from place_member m
       join place p on p.id = m.place_id
      where p.hidden_at is null
        and m.feature is not null and m.lat is not null
        and m.lat between $1 and $2 and m.lon between $3 and $4
        and exists (
          select 1 from place_member o
           where o.place_id = m.place_id
             and (o.osm_type, o.osm_id) <> (m.osm_type, m.osm_id)
        )
        ${filter}
      limit 1500`,
    params,
  )
}

/** Aus wie vielen OSM-Objekten ein Ort zusammengesetzt ist. */
export async function memberCount(placeId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'select count(*)::int as n from place_member where place_id = $1',
    [placeId],
  )
  return row?.n ?? 0
}

export async function getPlace(id: string): Promise<Place | null> {
  return queryOne<Place>('select * from place where id = $1 and hidden_at is null', [id])
}

/**
 * Orte im Kartenausschnitt.
 *
 * Ein gewoehnlicher Rechteckvergleich auf einem btree-Index. PostGIS wird erst
 * fuer die Umkreis-Abos aus KONZEPT.md E8 gebraucht.
 */
export async function placesInBBox(
  west: number,
  south: number,
  east: number,
  north: number,
  features: string[] = [],
  limit = 2000,
  /** Leer heisst: alle Zugangsarten. Sonst nur diese. */
  access: string[] = [],
  /** Treffpunkte (E20) nur, wenn es um Orte mit Terminen geht */
  includeMeetpoints = false,
): Promise<PlacePin[]> {
  const params: unknown[] = [south, north, west, east]
  let filter = includeMeetpoints ? '' : ' and not p.is_meetpoint'
  if (features.length > 0) {
    params.push(features)
    filter += ` and p.features && $${params.length}::text[]`
  }
  if (access.length > 0) {
    params.push(access)
    filter += ` and p.access_level = any($${params.length}::text[])`
  }

  return query<PlacePin>(
    `select p.id, p.name, p.lat, p.lon, p.features, p.feature_counts, p.access_level, p.is_paid,
            (select count(*)::int from event e
              where e.place_id = p.id
                and e.status = 'active'
                and e.visibility = 'public'
                and e.starts_at > now()) as upcoming
       from place p
      where p.hidden_at is null
        and p.lat between $1 and $2
        and p.lon between $3 and $4
        ${filter}
      order by upcoming desc, p.name
      limit ${limit}`,
    params,
  )
}

/** Orte mit den naechsten oeffentlichen Events. Fuer die Startseite. */
export async function placesWithUpcoming(limit = 20): Promise<(PlacePin & { next_at: Date })[]> {
  return query(
    `select p.id, p.name, p.lat, p.lon, p.features, p.feature_counts, p.access_level, p.is_paid,
            count(e.id)::int as upcoming,
            min(e.starts_at) as next_at
       from place p
       join event e on e.place_id = p.id
      where p.hidden_at is null
        and e.status = 'active'
        and e.visibility = 'public'
        and e.starts_at > now()
      group by p.id
      order by min(e.starts_at)
      limit $1`,
    [limit],
  )
}

/** Volltextnahe Suche ueber den Namen. Bewusst simpel gehalten. */
export async function searchPlaces(term: string, limit = 25): Promise<PlacePin[]> {
  return query<PlacePin>(
    `select p.id, p.name, p.lat, p.lon, p.features, p.feature_counts, p.access_level, p.is_paid, 0 as upcoming
       from place p
      where p.hidden_at is null and not p.is_meetpoint and p.name ilike $1
      order by p.name
      limit $2`,
    [`%${term}%`, limit],
  )
}

export async function countPlaces(): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'select count(*)::int as n from place where hidden_at is null and not is_meetpoint',
  )
  return row?.n ?? 0
}
