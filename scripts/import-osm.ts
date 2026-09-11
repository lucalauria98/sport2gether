/**
 * Erstbefuellung und Aktualisierung der Ortstabelle aus OpenStreetMap.
 *
 * Setzt KONZEPT.md E2 um: Overpass-Abfragen je Gebiet, Ergebnis in die
 * eigene Datenbank. Keine Live-Abfragen im Betrieb.
 *
 * Gebiete kommen aus OSM_IMPORT_AREAS in der .env, durch Komma getrennt,
 * etwa "Solingen,Wuppertal,Remscheid". Jedes Gebiet wird nacheinander
 * geladen und geschrieben. Ein Gebiet ist eine Verwaltungsgrenze in OSM
 * (kreisfreie Stadt admin_level 6 oder Gemeinde admin_level 8).
 *
 * Was je Gebiet passiert, in dieser Reihenfolge:
 *
 *   1. Private Objekte aussortieren. In Solingen stehen 1.225 Schwimmbecken,
 *      davon ist genau eines oeffentlich. Der Rest sind Gartenpools.
 *   2. Unbekanntes nie raten. Ein Spielfeld mit einer Sportart, die wir nicht
 *      kennen, wird nicht zum Bolzplatz. Es bleibt draussen und steht im
 *      Bericht.
 *   3. Objekte zu Orten zusammenfassen. OSM fuehrt jeden Tennisplatz einzeln,
 *      fuer uns ist die Anlage der Ort:
 *        a) Alles in einer Gelaendeflaeche (Sportanlage, Freizeitgelaende,
 *           Park, Bad, Stadion, Reitanlage, Schule) gehoert zu dieser Flaeche.
 *           Gleichnamige Flaechen naeher als 300 m sind eine Anlage.
 *        b) Gleichartige Objekte ohne Flaeche innerhalb eines Radius je
 *           Ausstattung werden ein Sammelort, hoechstens 200 m breit.
 *      In OSM wird dabei nichts geloescht. Die Einzelobjekte sind dort richtig.
 *   4. Namen bauen. Wo OSM keinen liefert: Typ plus naechste Strasse, bei
 *      Mehrfachnamen durchnummeriert.
 *   5. Schreiben. Orte per Anker-Objekt aktualisieren, Mitglieder in
 *      place_member, Termine an aufgegangenen Orten umhaengen, aufgegangene
 *      und nicht mehr gelieferte Orte im Gebiet ausblenden.
 *   6. Bericht. Unbekannte Sportarten, zu breite Sammelorte, gleiche Namen.
 *
 * Erneutes Ausfuehren ist sicher. Von Menschen geaenderte Namen, Ausstattung
 * und Betreiber-Links bleiben erhalten.
 */
import { loadEnv } from './env.ts'

loadEnv()

const { query, queryOne, exec, closeDb } = await import('../src/lib/db.ts')
const {
  featuresFromOsmTags,
  unknownSports,
  osmTypeLabel,
  clusterLabel,
  parentKindLabel,
  isPaidFromOsmTags,
  accessLevelFrom,
  DETAIL_TAGS,
} = await import('../src/lib/activities.ts')
const {
  pointInRing,
  ringCentroid,
  ringAreaHa,
  singleLinkage,
  singleLinkageCapped,
  centroid,
  distanceM,
} = await import('../src/lib/cluster.ts')

type OsmTags = Record<string, string>
type LatLon = { lat: number; lon: number }
type OsmElement = {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: LatLon
  geometry?: LatLon[]
  members?: { type: string; role?: string; geometry?: LatLon[] }[]
  tags?: OsmTags
}

const OVERPASS = 'https://overpass-api.de/api/interpreter'

const AREAS = (process.env.OSM_IMPORT_AREAS ?? process.env.OSM_IMPORT_AREA ?? 'Solingen')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

/** Radius fuer gleichartige Objekte ohne umgebende Flaeche, je Ausstattung. */
const CLUSTER_RADIUS_M: Record<string, number> = { default: 75, spielplatz: 100, reiten: 120 }
const radiusFor = (feature: string) => CLUSTER_RADIUS_M[feature] ?? CLUSTER_RADIUS_M['default']!

/** Breiter als das darf kein Sammelort sein. Sonst wird er geteilt. */
const CLUSTER_SPAN_CAP_M = 200

/** Gleichnamige Gelaende naeher als das sind eine Anlage. */
const SAME_NAME_MERGE_M = 300

const FACILITY_LEISURE =
  'pitch|playground|fitness_station|fitness_centre|skatepark|track|sports_centre|swimming_area|swimming_pool|water_park|golf_course|miniature_golf|bowling_alley|ice_rink|dance'

const PARENT_KINDS = new Set([
  'sports_centre',
  'recreation_ground',
  'park',
  'water_park',
  'swimming_pool',
  'stadium',
  'horse_riding',
  'school',
  'university',
  'college',
])

const STREET_HIGHWAY =
  'residential|living_street|unclassified|tertiary|secondary|primary|pedestrian|footway|path|service'

// ---------------------------------------------------------------------------
// Overpass
// ---------------------------------------------------------------------------

async function overpass(ql: string, attempt = 1): Promise<OsmElement[]> {
  const res = await fetch(OVERPASS, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'sport2gether-import/0.5 (Regionsimport)',
    },
    body: new URLSearchParams({ data: ql }).toString(),
  })
  if (res.status === 429 || res.status === 504) {
    if (attempt >= 4) throw new Error(`Overpass ist ueberlastet (${res.status}), aufgegeben.`)
    const waitS = 20 * attempt
    console.log(`  Overpass antwortet ${res.status}, warte ${waitS} s ...`)
    await new Promise((r) => setTimeout(r, waitS * 1000))
    return overpass(ql, attempt + 1)
  }
  if (!res.ok) throw new Error(`Overpass antwortete mit ${res.status}: ${await res.text()}`)
  const json = (await res.json()) as { elements: OsmElement[] }
  return json.elements ?? []
}

/** Kreisfreie Stadt (6) oder Gemeinde (8). */
function areaSelector(name: string): string {
  const safe = name.replace(/["\\]/g, '')
  return `area["name"="${safe}"]["boundary"="administrative"]["admin_level"~"^(6|8)$"]->.a;`
}

// ---------------------------------------------------------------------------
// Helfer
// ---------------------------------------------------------------------------

function coordsOf(el: OsmElement): LatLon | null {
  if (typeof el.lat === 'number' && typeof el.lon === 'number') return { lat: el.lat, lon: el.lon }
  if (el.center) return el.center
  return null
}

function ringsOf(el: OsmElement): LatLon[][] {
  if (el.type === 'way' && el.geometry && el.geometry.length > 3) {
    const g = el.geometry
    const closed = g[0]!.lat === g[g.length - 1]!.lat && g[0]!.lon === g[g.length - 1]!.lon
    return closed ? [g] : []
  }
  if (el.type === 'relation' && el.members) {
    return el.members
      .filter((m) => m.role === 'outer' && m.geometry && m.geometry.length > 3)
      .map((m) => m.geometry!)
  }
  return []
}

function isPublic(tags: OsmTags): boolean {
  const access = tags['access']
  if (access === 'private' || access === 'customers' || access === 'no') return false
  if (tags['leisure'] === 'swimming_pool' && access !== 'yes') return false
  return true
}

function usableOsmName(raw: string | undefined): string | null {
  const name = raw?.trim()
  if (!name || name.length < 3) return null
  if (/^(nr\.?\s*)?\d+$/i.test(name)) return null
  return name
}

function pickDetails(tags: OsmTags): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of DETAIL_TAGS) {
    const v = tags[k]?.trim()
    if (v) out[k] = v
  }
  return out
}

/** Details gleichartiger Objekte: nur Werte, in denen sich alle einig sind. */
function mergeDetails(list: OsmTags[]): Record<string, string> {
  const values = new Map<string, Set<string>>()
  for (const tags of list) {
    for (const [k, v] of Object.entries(pickDetails(tags))) {
      let set = values.get(k)
      if (!set) values.set(k, (set = new Set()))
      set.add(v)
    }
  }
  const out: Record<string, string> = {}
  for (const [k, set] of values) if (set.size === 1) out[k] = [...set][0]!
  return out
}

function websiteOf(tags: OsmTags): string | null {
  const raw = (tags['website'] ?? tags['contact:website'] ?? '').trim()
  if (!raw) return null
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

function polygonOf(ring: LatLon[]): object {
  return { type: 'Polygon', coordinates: [ring.map((p) => [p.lon, p.lat])] }
}

const CELL = 0.01
type StreetPoint = LatLon & { name: string }

function buildStreetIndex(streets: OsmElement[]): Map<string, StreetPoint[]> {
  const index = new Map<string, StreetPoint[]>()
  for (const el of streets) {
    const name = el.tags?.name
    if (!name || !el.geometry) continue
    for (const p of el.geometry) {
      const key = `${Math.floor(p.lat / CELL)}:${Math.floor(p.lon / CELL)}`
      let bucket = index.get(key)
      if (!bucket) index.set(key, (bucket = []))
      bucket.push({ lat: p.lat, lon: p.lon, name })
    }
  }
  return index
}

function nearestStreet(index: Map<string, StreetPoint[]>, p: LatLon, maxM = 300): string | null {
  const cLat = Math.floor(p.lat / CELL)
  const cLon = Math.floor(p.lon / CELL)
  let best: string | null = null
  let bestDist = maxM
  for (let dLat = -1; dLat <= 1; dLat++) {
    for (let dLon = -1; dLon <= 1; dLon++) {
      const bucket = index.get(`${cLat + dLat}:${cLon + dLon}`)
      if (!bucket) continue
      for (const s of bucket) {
        const d = distanceM(p, s)
        if (d < bestDist) {
          bestDist = d
          best = s.name
        }
      }
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Typen fuer den Aufbau
// ---------------------------------------------------------------------------

type Obj = LatLon & {
  key: string
  type: OsmElement['type']
  id: number
  tags: OsmTags
  features: string[]
  primary: string
}

type Parent = {
  key: string
  type: OsmElement['type']
  id: number
  tags: OsmTags
  kind: string
  rings: LatLon[][]
  ha: number
  center: LatLon
  children: Obj[]
}

type Member = { type: string; id: number; feature: string | null; lat: number; lon: number }

type Draft = LatLon & {
  anchorType: string
  anchorId: number
  name: string
  synthesized: boolean
  features: string[]
  counts: Record<string, number>
  details: Record<string, string>
  isPaid: boolean
  accessLevel: string
  operatorUrl: string | null
  street: string | null
  outline: object | null
  members: Member[]
}

type BBox = { south: number; west: number; north: number; east: number }

type AreaResult = {
  area: string
  drafts: Draft[]
  bbox: BBox | null
  stats: Record<string, number>
  unknownSports: Map<string, number>
  wideClusters: { primary: string; n: number; spanM: number; street: string | null }[]
}

function countFeatures(children: Obj[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const c of children) for (const f of c.features) counts[f] = (counts[f] ?? 0) + 1
  return counts
}

// ---------------------------------------------------------------------------
// Ein Gebiet laden und zu Orten verarbeiten
// ---------------------------------------------------------------------------

async function buildArea(area: string): Promise<AreaResult> {
  const sel = areaSelector(area)
  const stats: Record<string, number> = {}
  const unknownSportCounter = new Map<string, number>()

  console.log(`\n=== ${area} ===`)
  console.log('Lade Sportstaetten ...')
  const facilities = await overpass(`[out:json][timeout:180];${sel}
nwr["leisure"~"^(${FACILITY_LEISURE})$"](area.a);
out tags center;`)
  console.log(`  ${facilities.length} Objekte erhalten.`)
  if (facilities.length === 0) {
    console.log('  Nichts gefunden. Stimmt der Name der Verwaltungsgrenze in OSM?')
  }

  console.log('Lade Gelaendeflaechen ...')
  const parentEls = await overpass(`[out:json][timeout:180];${sel}
(
  wr["leisure"~"^(sports_centre|park|water_park|swimming_pool|stadium|horse_riding|playground)$"](area.a);
  wr["landuse"="recreation_ground"](area.a);
  wr["amenity"~"^(school|university|college)$"](area.a);
);
out tags geom;`)
  console.log(`  ${parentEls.length} Flaechen erhalten.`)

  // Spielplatzflaechen sind keine Eltern, aber ein Pruefstein: eine
  // Fitnessstation darin ist Spielgeraet. In Solingen liegen 26 von 85
  // Fitnessstationen in Spielplaetzen, fast alle eine einzelne Reckstange.
  // Sie machen aus dem Spielplatz kein Outdoor-Gym.
  const playgroundRings: LatLon[][] = []
  for (const el of parentEls) {
    if (el.tags?.['leisure'] === 'playground') playgroundRings.push(...ringsOf(el))
  }
  const inPlayground = (p: LatLon) =>
    playgroundRings.some((r) => Math.abs(p.lat - r[0]!.lat) < 0.01 && pointInRing(p, r))

  console.log('Lade Strassennamen ...')
  const streets = await overpass(`[out:json][timeout:180];${sel}
way["highway"~"^(${STREET_HIGHWAY})$"]["name"](area.a);
out geom;`)
  console.log(`  ${streets.length} benannte Wege erhalten.`)
  const streetIndex = buildStreetIndex(streets)

  // --- Eltern ---------------------------------------------------------------
  const parents: Parent[] = []
  const parentKeys = new Set<string>()
  for (const el of parentEls) {
    const tags = el.tags ?? {}
    const kind = tags['leisure'] ?? tags['landuse'] ?? tags['amenity'] ?? ''
    if (!PARENT_KINDS.has(kind)) continue
    if (tags['access'] === 'private' || tags['access'] === 'no') continue
    const rings = ringsOf(el)
    if (rings.length === 0) continue
    const biggest = rings.reduce((a, b) => (ringAreaHa(a) >= ringAreaHa(b) ? a : b))
    if (kind === 'swimming_pool' && tags['access'] !== 'yes' && ringAreaHa(biggest) < 0.3) continue
    const key = `${el.type}/${el.id}`
    parentKeys.add(key)
    parents.push({
      key,
      type: el.type,
      id: el.id,
      tags,
      kind,
      rings,
      ha: ringAreaHa(biggest),
      center: ringCentroid(biggest),
      children: [],
    })
  }

  // Gleichnamige Gelaende nahe beieinander sind eine Anlage.
  {
    const byName = new Map<string, Parent[]>()
    for (const p of parents) {
      const n = usableOsmName(p.tags['name'])
      if (!n) continue
      const list = byName.get(n)
      if (list) list.push(p)
      else byName.set(n, [p])
    }
    const absorbed = new Set<string>()
    for (const [, list] of byName) {
      if (list.length < 2) continue
      const groups = singleLinkage(
        list.map((p) => ({ lat: p.center.lat, lon: p.center.lon, p })),
        SAME_NAME_MERGE_M,
      )
      for (const g of groups) {
        if (g.length < 2) continue
        const sorted = g.map((x) => x.p).sort((a, b) => b.ha - a.ha)
        const keep = sorted[0]!
        for (const other of sorted.slice(1)) {
          keep.rings.push(...other.rings)
          absorbed.add(other.key)
        }
      }
    }
    for (let i = parents.length - 1; i >= 0; i--) {
      if (absorbed.has(parents[i]!.key)) parents.splice(i, 1)
    }
    stats.sameNameMerged = absorbed.size
  }

  // --- Objekte --------------------------------------------------------------
  const objects: Obj[] = []
  stats.skippedPrivate = 0
  stats.skippedNoCoords = 0
  stats.skippedUnknownSport = 0
  for (const el of facilities) {
    const tags = el.tags ?? {}
    if (!isPublic(tags)) {
      stats.skippedPrivate++
      continue
    }
    const c = coordsOf(el)
    if (!c) {
      stats.skippedNoCoords++
      continue
    }
    const key = `${el.type}/${el.id}`
    if (parentKeys.has(key)) continue
    let features = featuresFromOsmTags(tags)
    if (tags['leisure'] === 'fitness_station' && inPlayground(c)) {
      features = ['spielplatz']
      stats.fitnessInPlayground = (stats.fitnessInPlayground ?? 0) + 1
    }
    const unknown = unknownSports(tags)
    for (const u of unknown) unknownSportCounter.set(u, (unknownSportCounter.get(u) ?? 0) + 1)
    if (features.length === 0 && unknown.length > 0) {
      stats.skippedUnknownSport++
      continue
    }
    objects.push({
      key,
      type: el.type,
      id: el.id,
      tags,
      lat: c.lat,
      lon: c.lon,
      features,
      primary: features[0] ?? 'unbekannt',
    })
  }
  stats.objects = objects.length

  // Rechteck des Gebiets aus den Objekten, mit etwas Rand.
  let bbox: BBox | null = null
  if (objects.length > 0) {
    bbox = { south: 90, west: 180, north: -90, east: -180 }
    for (const o of objects) {
      bbox.south = Math.min(bbox.south, o.lat)
      bbox.north = Math.max(bbox.north, o.lat)
      bbox.west = Math.min(bbox.west, o.lon)
      bbox.east = Math.max(bbox.east, o.lon)
    }
    bbox.south -= 0.005
    bbox.north += 0.005
    bbox.west -= 0.008
    bbox.east += 0.008
  }

  // --- Regel 1: in einer Flaeche --------------------------------------------
  const orphans: Obj[] = []
  for (const o of objects) {
    let best: Parent | null = null
    for (const p of parents) {
      if (Math.abs(o.lat - p.center.lat) > 0.03) continue
      if (!p.rings.some((r) => pointInRing(o, r))) continue
      if (!best || p.ha < best.ha) best = p
    }
    if (best) best.children.push(o)
    else orphans.push(o)
  }
  stats.inParents = objects.length - orphans.length

  // --- Regel 2: gleichartige Nachbarn ---------------------------------------
  const byPrimary = new Map<string, Obj[]>()
  for (const o of orphans) {
    const list = byPrimary.get(o.primary)
    if (list) list.push(o)
    else byPrimary.set(o.primary, [o])
  }
  const groups: Obj[][] = []
  for (const [primary, list] of byPrimary) {
    if (primary === 'unbekannt') {
      for (const o of list) groups.push([o])
      continue
    }
    groups.push(...singleLinkageCapped(list, radiusFor(primary), CLUSTER_SPAN_CAP_M))
  }
  stats.clustered = orphans.length - groups.length

  const wideClusters: AreaResult['wideClusters'] = []
  for (const g of groups) {
    if (g.length < 2) continue
    let span = 0
    for (const a of g) for (const b of g) span = Math.max(span, distanceM(a, b))
    if (span > CLUSTER_SPAN_CAP_M) {
      wideClusters.push({
        primary: g[0]!.primary,
        n: g.length,
        spanM: Math.round(span),
        street: nearestStreet(streetIndex, centroid(g)),
      })
    }
  }

  // --- Orte bauen -----------------------------------------------------------
  const drafts: Draft[] = []
  stats.fromParents = 0
  stats.fromClusters = 0
  stats.singles = 0

  for (const p of parents) {
    if (p.children.length === 0 && p.kind !== 'sports_centre') continue
    const own = featuresFromOsmTags(p.tags)
    const childCounts = countFeatures(p.children)
    // Die eigene Art der Flaeche zuerst, sie bestimmt das Kartensymbol.
    const counts: Record<string, number> = {}
    for (const f of own) counts[f] = childCounts[f] ?? 1
    for (const [f, n] of Object.entries(childCounts)) if (!(f in counts)) counts[f] = n
    const features = Object.keys(counts)
    const street = nearestStreet(streetIndex, p.center)
    const osmName = usableOsmName(p.tags['name'])
    const name = osmName ?? `${parentKindLabel(p.kind)}${street ? ` ${street}` : ''}`
    drafts.push({
      lat: p.center.lat,
      lon: p.center.lon,
      anchorType: p.type,
      anchorId: p.id,
      name,
      synthesized: !osmName,
      features,
      counts,
      details: pickDetails(p.tags),
      isPaid: isPaidFromOsmTags(p.tags, own),
      accessLevel: accessLevelFrom(p.tags, {
        parentKind: p.kind,
        name,
        isPaid: isPaidFromOsmTags(p.tags, own),
      }),
      operatorUrl: websiteOf(p.tags),
      street,
      outline: polygonOf(p.rings.reduce((a, b) => (ringAreaHa(a) >= ringAreaHa(b) ? a : b))),
      members: [
        { type: p.type, id: p.id, feature: null, lat: p.center.lat, lon: p.center.lon },
        ...p.children.map((c) => ({
          type: c.type,
          id: c.id,
          feature: c.primary,
          lat: c.lat,
          lon: c.lon,
        })),
      ],
    })
    if (p.children.length > 0) stats.fromParents++
    else stats.singles++
  }

  for (const g of groups) {
    g.sort((a, b) => a.id - b.id || a.type.localeCompare(b.type))
    const anchor = g[0]!
    const c = g.length === 1 ? anchor : centroid(g)
    const counts = countFeatures(g)
    const features = Object.keys(counts)
    const street = nearestStreet(streetIndex, c)
    const osmName = g.map((o) => usableOsmName(o.tags['name'])).find(Boolean) ?? null
    let name: string
    if (osmName) {
      name = osmName
    } else {
      const type =
        g.length > 1
          ? (clusterLabel(anchor.primary) ?? osmTypeLabel(anchor.tags))
          : osmTypeLabel(anchor.tags)
      const ref = anchor.tags['addr:street']?.trim() ?? street
      name = ref ? `${type} ${ref}` : type
      const bare = anchor.tags['name']?.trim()
      if (g.length === 1 && bare && /^\d+$/.test(bare)) name += ` (Nr. ${bare})`
    }
    drafts.push({
      lat: c.lat,
      lon: c.lon,
      anchorType: anchor.type,
      anchorId: anchor.id,
      name,
      synthesized: !osmName,
      features,
      counts,
      details: mergeDetails(g.map((o) => o.tags)),
      isPaid: g.some((o) => isPaidFromOsmTags(o.tags, o.features)),
      // Traegt irgendein Mitglied ein Vereins- oder Schulsignal, gilt es fuer
      // den ganzen Sammelort. Der Name des Ortes zaehlt mit.
      accessLevel:
        g
          .map((o) => accessLevelFrom(o.tags, { name, isPaid: false }))
          .find((a) => a !== 'public') ??
        (g.some((o) => isPaidFromOsmTags(o.tags, o.features)) ? 'commercial' : 'public'),
      operatorUrl: g.map((o) => websiteOf(o.tags)).find(Boolean) ?? null,
      street,
      outline: null,
      members: g.map((o) => ({ type: o.type, id: o.id, feature: o.primary, lat: o.lat, lon: o.lon })),
    })
    if (g.length > 1) stats.fromClusters++
    else stats.singles++
  }

  // Mehrfach vergebene Namen durchnummerieren. Echte OSM-Namen bleiben,
  // selbst gebaute werden nummeriert, auch bei Kollision mit einem echten.
  const seen = new Map<string, Draft[]>()
  for (const d of drafts) {
    const list = seen.get(d.name)
    if (list) list.push(d)
    else seen.set(d.name, [d])
  }
  stats.numbered = 0
  for (const [, list] of seen) {
    if (list.length < 2) continue
    const real = list.filter((d) => !d.synthesized)
    const synth = list.filter((d) => d.synthesized).sort((a, b) => a.anchorId - b.anchorId)
    synth.forEach((d, i) => {
      d.name = `${d.name} ${real.length + i + 1}`
      stats.numbered!++
    })
  }

  return { area, drafts, bbox, stats, unknownSports: unknownSportCounter, wideClusters }
}

// ---------------------------------------------------------------------------
// Schreiben
// ---------------------------------------------------------------------------

async function writeArea(r: AreaResult): Promise<void> {
  if (!r.bbox) {
    console.log(`  ${r.area}: nichts zu schreiben.`)
    return
  }
  const { south, west, north, east } = r.bbox

  // Mitgliedschaften des Gebiets neu aufbauen.
  //
  // Nach Gebiet, NICHT nach Rechteck. Stadtrechtecke ueberlappen sich stark:
  // Koelns Rechteck reicht weiter nach Osten als Solingens Westrand. Frueher
  // hat der letzte Lauf deshalb die Orte der Nachbarstadt ausgeblendet.
  await exec(
    `delete from place_member where place_id in (
       select id from place where source = 'osm' and import_area = $1)`,
    [r.area],
  )

  const writtenIds: string[] = []
  let paid = 0
  let withDetails = 0

  for (const d of r.drafts) {
    if (d.isPaid) paid++
    if (Object.keys(d.details).length > 0) withDetails++

    const row = await queryOne<{ id: string }>(
      `insert into place
         (name, lat, lon, source, osm_type, osm_id, features, feature_counts, street,
          details, is_paid, operator_url, outline, import_area, access_level)
       values ($1, $2, $3, 'osm', $4, $5, $6::text[], $7::jsonb, $8, $9::jsonb, $10, $11, $12::jsonb,
               $13, $14)
       on conflict (osm_type, osm_id) where osm_id is not null
       do update set
         lat = excluded.lat,
         lon = excluded.lon,
         features = case when place.features_edited then place.features else excluded.features end,
         feature_counts = case when place.features_edited then place.feature_counts else excluded.feature_counts end,
         street = excluded.street,
         details = excluded.details,
         is_paid = excluded.is_paid,
         outline = excluded.outline,
         operator_url = coalesce(place.operator_url, excluded.operator_url),
         name = case when place.name_edited then place.name else excluded.name end,
         import_area = excluded.import_area,
         access_level = case when place.access_edited then place.access_level
                             else excluded.access_level end,
         hidden_at = null
       returning id`,
      [
        d.name,
        d.lat,
        d.lon,
        d.anchorType,
        d.anchorId,
        d.features,
        JSON.stringify(d.counts),
        d.street,
        JSON.stringify(d.details),
        d.isPaid,
        d.operatorUrl,
        d.outline ? JSON.stringify(d.outline) : null,
        r.area,
        d.accessLevel,
      ],
    )
    writtenIds.push(row!.id)

    for (const m of d.members) {
      await exec(
        `insert into place_member (osm_type, osm_id, place_id, feature, lat, lon)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (osm_type, osm_id) do update
           set place_id = excluded.place_id, feature = excluded.feature,
               lat = excluded.lat, lon = excluded.lon`,
        [m.type, m.id, row!.id, m.feature, m.lat, m.lon],
      )
    }
  }

  // Termine, die an einem aufgegangenen Ort haengen, wandern mit.
  const moved = await query<{ id: string }>(
    `update event e set place_id = m.place_id
       from place p
       join place_member m on m.osm_type = p.osm_type and m.osm_id = p.osm_id
      where e.place_id = p.id and m.place_id <> p.id
      returning e.id`,
  )

  // Aufgegangene Einzelorte und nicht mehr gelieferte Orte im Gebiet ausblenden.
  const hidden = await query<{ id: string }>(
    `update place p set hidden_at = now()
      where p.source = 'osm' and p.hidden_at is null
        and p.import_area = $1
        and p.id <> all($2::uuid[])
      returning p.id`,
    [r.area, writtenIds],
  )

  await exec(
    `insert into import_area (name, south, west, north, east, place_count, imported_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (name) do update set
       south = excluded.south, west = excluded.west, north = excluded.north,
       east = excluded.east, place_count = excluded.place_count, imported_at = now()`,
    [r.area, south, west, north, east, r.drafts.length],
  )

  const s = r.stats
  console.log(`Geschrieben: ${r.area}`)
  console.log(`  Objekte (oeffentlich):        ${s.objects}`)
  console.log(`    in Flaechen aufgegangen:    ${s.inParents}`)
  console.log(`    als Nachbarn zusammengefasst: ${s.clustered}`)
  console.log(`  Orte:                         ${r.drafts.length}`)
  console.log(`    Anlagen mit Einzelobjekten: ${s.fromParents}`)
  console.log(`    Sammelorte ohne Flaeche:    ${s.fromClusters}`)
  console.log(`    einzelne Objekte:           ${s.singles}`)
  console.log(`    durchnummeriert:            ${s.numbered}`)
  console.log(`    mit Detailangaben:          ${withDetails}`)
  console.log(`    kostenpflichtig:            ${paid}`)
  console.log(`  verworfen: privat ${s.skippedPrivate}, ohne Koordinate ${s.skippedNoCoords}, unbekannte Sportart ${s.skippedUnknownSport}`)
  console.log(`  gleichnamige Flaechen zusammengelegt: ${s.sameNameMerged}`)
  const byAccess = new Map<string, number>()
  for (const d of r.drafts) byAccess.set(d.accessLevel, (byAccess.get(d.accessLevel) ?? 0) + 1)
  console.log(
    `  Zugaenglichkeit: ${[...byAccess.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`,
  )
  console.log(`  Fitnessstationen in Spielplaetzen, als Spielgeraet gewertet: ${s.fitnessInPlayground ?? 0}`)
  console.log(`  Termine umgehaengt: ${moved.length}, ausgeblendet: ${hidden.length}`)

  console.log('  Datenqualitaet:')
  if (r.unknownSports.size > 0) {
    const list = [...r.unknownSports.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([k, v]) => `${k} (${v})`)
      .join(', ')
    console.log(`    unbekannte sport-Werte: ${list}`)
  }
  if (r.wideClusters.length > 0) {
    console.log(`    Sammelorte breiter als ${CLUSTER_SPAN_CAP_M} m: ${r.wideClusters.length}`)
  }
  const sameNames = await query<{ name: string; n: number }>(
    `select name, count(*)::int as n from place
      where hidden_at is null and import_area = $1
      group by name having count(*) > 1
      order by n desc, name limit 6`,
    [r.area],
  )
  if (sameNames.length > 0) {
    console.log(`    gleiche Namen: ${sameNames.map((x) => `${x.n}x ${x.name}`).join('; ')}`)
  }
}

// ---------------------------------------------------------------------------

console.log(`Gebiete: ${AREAS.join(', ')}`)
for (const area of AREAS) {
  try {
    const result = await buildArea(area)
    await writeArea(result)
  } catch (err) {
    console.error(`  ${area} fehlgeschlagen: ${(err as Error).message}`)
  }
}

const total = await queryOne<{ n: string }>(
  'select count(*)::text as n from place where hidden_at is null',
)
const areas = await query<{ name: string; place_count: number }>(
  'select name, place_count from import_area order by name',
)
console.log('')
console.log(`Sichtbare Orte insgesamt: ${total?.n}`)
console.log(`Importierte Gebiete: ${areas.map((a) => `${a.name} (${a.place_count})`).join(', ')}`)

await closeDb()
