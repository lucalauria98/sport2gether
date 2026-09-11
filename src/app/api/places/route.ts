import { NextResponse } from 'next/server'
import { membersInBBox, outlinesInBBox, placesInBBox } from '@/lib/places'
import { colorForFeatures, feature } from '@/lib/activities'

/**
 * Kartendaten im Ausschnitt als GeoJSON.
 *
 * Drei Arten von Features, unterschieden ueber properties.kind:
 *   place    Ein Punkt je Ort. Immer.
 *   outline  Umriss einer Anlage als Polygon. Nur mit detail=1.
 *   member   Einzelobjekt eines Sammelorts, etwa der Fussballplatz auf dem
 *            Schulhof. Nur mit detail=1.
 *
 * Die Karte im Browser ruft ausschliesslich diesen eigenen Endpunkt auf und
 * niemals eine fremde Datenbank. Siehe KONZEPT.md Abschnitt 7, Regel 1.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)

  const bbox = (url.searchParams.get('bbox') ?? '').split(',').map(Number)
  if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) {
    return NextResponse.json({ error: 'bbox fehlt oder ist ungültig' }, { status: 400 })
  }
  const [west, south, east, north] = bbox as [number, number, number, number]

  const features = (url.searchParams.get('features') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const detail = url.searchParams.get('detail') === '1'

  // Zugangsarten: leer heisst alle. Ohne Parameter zeigt die Karte nur
  // oeffentliche Plaetze, denn darum geht es primaer.
  const accessParam = url.searchParams.get('access')
  const access =
    accessParam === null
      ? ['public']
      : accessParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)

  const [places, outlines, members] = await Promise.all([
    placesInBBox(west, south, east, north, features, 2000, access),
    detail ? outlinesInBBox(west, south, east, north, access) : Promise.resolve([]),
    detail ? membersInBBox(west, south, east, north, features, access) : Promise.resolve([]),
  ])

  const out: object[] = []

  for (const o of outlines) {
    out.push({
      type: 'Feature',
      id: `o-${o.id}`,
      geometry: o.outline,
      properties: { kind: 'outline', id: o.id, name: o.name, color: colorForFeatures(o.features) },
    })
  }

  for (const p of places) {
    out.push({
      type: 'Feature',
      id: p.id,
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: {
        kind: 'place',
        id: p.id,
        name: p.name,
        features: p.features.join(','),
        counts: JSON.stringify(p.feature_counts ?? {}),
        // Symbol wie in der Legende: die erste Ausstattung.
        icon: p.features[0] ?? '',
        upcoming: p.upcoming ?? 0,
        access: p.access_level,
        is_paid: p.is_paid,
        color: colorForFeatures(p.features),
      },
    })
  }

  // Je Anlage und Sportart genau ein Symbol, am Schwerpunkt der Einzelobjekte.
  // Zehn Tennisplaetze sind ein Tennissymbol mit "×10", nicht zehn Symbole.
  // Das beantwortet "wo auf dem Gelaende ist was", ohne alles zu wiederholen.
  const grouped = new Map<
    string,
    { place_id: string; place_name: string; feature: string; lat: number; lon: number; n: number }
  >()
  for (const m of members) {
    const key = `${m.place_id}|${m.feature}`
    const g = grouped.get(key)
    if (g) {
      g.lat += m.lat
      g.lon += m.lon
      g.n += 1
    } else {
      grouped.set(key, {
        place_id: m.place_id,
        place_name: m.place_name,
        feature: m.feature,
        lat: m.lat,
        lon: m.lon,
        n: 1,
      })
    }
  }

  for (const g of grouped.values()) {
    const f = feature(g.feature)
    const lat = g.lat / g.n
    const lon = g.lon / g.n
    const base = f ? `${f.emoji} ${f.label}` : g.feature
    out.push({
      type: 'Feature',
      id: `m-${g.place_id}-${g.feature}`,
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        kind: 'member',
        id: g.place_id,
        name: g.place_name,
        feature: g.feature,
        icon: g.feature,
        count: g.n,
        label: g.n > 1 ? `${base} ×${g.n}` : base,
        activity: f?.label ?? g.feature,
        color: f?.color ?? '#64748b',
      },
    })
  }

  return NextResponse.json({ type: 'FeatureCollection', features: out })
}
