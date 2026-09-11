/**
 * Reine Geometrie fuer die Zusammenfassung von OSM-Objekten zu Orten.
 *
 * OpenStreetMap fuehrt jeden Tennisplatz, jedes Fitnessgeraet und jede
 * Tischtennisplatte als eigenes Objekt. Das ist dort richtig. Fuer uns ist die
 * Anlage der Ort und die Anzahl eine Eigenschaft davon. Zwei Regeln:
 *
 *   1. Liegt ein Objekt in einer Sportanlage, einem Freizeitgelaende oder
 *      einem Park, gehoert es zu dieser Flaeche.
 *   2. Gleichartige Objekte ohne umgebende Flaeche, die dicht beieinander
 *      liegen, werden zu einem Sammelort.
 *
 * Keine Abhaengigkeiten, damit der Selbsttest die Funktionen direkt pruefen
 * kann.
 */

export type LatLon = { lat: number; lon: number }
export type Ring = LatLon[]

const M_PER_DEG_LAT = 111_320

/** Entfernung in Metern. Fuer Abstaende unter einigen Kilometern genau genug. */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = (a.lat - b.lat) * M_PER_DEG_LAT
  const dLon = (a.lon - b.lon) * M_PER_DEG_LAT * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(dLat, dLon)
}

/** Punkt-in-Polygon nach dem Strahlverfahren. */
export function pointInRing(p: LatLon, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i]!.lat
    const xi = ring[i]!.lon
    const yj = ring[j]!.lat
    const xj = ring[j]!.lon
    const crosses = yi > p.lat !== yj > p.lat
    if (crosses) {
      const x = ((xj - xi) * (p.lat - yi)) / (yj - yi || 1e-12) + xi
      if (p.lon < x) inside = !inside
    }
  }
  return inside
}

export function ringCentroid(ring: Ring): LatLon {
  let lat = 0
  let lon = 0
  for (const p of ring) {
    lat += p.lat
    lon += p.lon
  }
  return { lat: lat / ring.length, lon: lon / ring.length }
}

/** Flaeche in Hektar ueber die Gaussche Trapezformel in Metern. */
export function ringAreaHa(ring: Ring): number {
  if (ring.length < 3) return 0
  const lat0 = ring[0]!.lat
  const k = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180)
  let s = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!
    const b = ring[i + 1]!
    s += a.lon * k * (b.lat * M_PER_DEG_LAT) - b.lon * k * (a.lat * M_PER_DEG_LAT)
  }
  return Math.abs(s) / 2 / 10_000
}

/**
 * Single-Linkage-Clustering: alles, was ueber eine Kette von Nachbarn
 * innerhalb des Radius verbunden ist, landet in einer Gruppe.
 *
 * Ein grobes Gitter verhindert den Vergleich jedes Punkts mit jedem.
 */
export function singleLinkage<T extends LatLon>(items: T[], radiusM: number): T[][] {
  const parent = items.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!
      i = parent[i]!
    }
    return i
  }
  const union = (a: number, b: number) => {
    parent[find(a)] = find(b)
  }

  const cell = (radiusM / M_PER_DEG_LAT) * 2
  const grid = new Map<string, number[]>()
  const keyOf = (p: LatLon) => `${Math.floor(p.lat / cell)}:${Math.floor(p.lon / cell)}`

  items.forEach((it, i) => {
    const k = keyOf(it)
    const bucket = grid.get(k)
    if (bucket) bucket.push(i)
    else grid.set(k, [i])
  })

  items.forEach((it, i) => {
    const cLat = Math.floor(it.lat / cell)
    const cLon = Math.floor(it.lon / cell)
    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLon = -1; dLon <= 1; dLon++) {
        const bucket = grid.get(`${cLat + dLat}:${cLon + dLon}`)
        if (!bucket) continue
        for (const j of bucket) {
          if (j <= i) continue
          if (distanceM(it, items[j]!) <= radiusM) union(i, j)
        }
      }
    }
  })

  const groups = new Map<number, T[]>()
  items.forEach((it, i) => {
    const r = find(i)
    const g = groups.get(r)
    if (g) g.push(it)
    else groups.set(r, [it])
  })
  return [...groups.values()]
}

/** Groesste Entfernung zweier Punkte einer Gruppe in Metern. */
export function spanM(points: LatLon[]): number {
  let best = 0
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = distanceM(points[i]!, points[j]!)
      if (d > best) best = d
    }
  }
  return best
}

/**
 * Single-Linkage mit Obergrenze fuer die Ausdehnung.
 *
 * Ketten sind das Problem der Single-Linkage: zwoelf Spielplaetze einer
 * Siedlung, jeder 90 m vom naechsten, werden ein 1 km langer Sammelort.
 * Eine Gruppe, die breiter ist als capM, wird mit kleinerem Radius erneut
 * geteilt, bis jede Gruppe in die Grenze passt oder der Radius unter 30 m
 * faellt.
 */
export function singleLinkageCapped<T extends LatLon>(
  items: T[],
  radiusM: number,
  capM: number,
): T[][] {
  const out: T[][] = []
  for (const g of singleLinkage(items, radiusM)) {
    if (g.length < 2 || spanM(g) <= capM || radiusM * 0.7 < 30) {
      out.push(g)
    } else {
      out.push(...singleLinkageCapped(g, radiusM * 0.7, capM))
    }
  }
  return out
}

/** Schwerpunkt einer Punktmenge. */
export function centroid(points: LatLon[]): LatLon {
  let lat = 0
  let lon = 0
  for (const p of points) {
    lat += p.lat
    lon += p.lon
  }
  return { lat: lat / points.length, lon: lon / points.length }
}
