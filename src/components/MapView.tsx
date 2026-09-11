'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  GeolocateControl,
  Map as MlMap,
  NavigationControl,
  Popup,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  ACCESS_LEVELS,
  FEATURES,
  PRIMARY_FEATURES,
  SECONDARY_FEATURES,
  type Feature,
} from '@/lib/activities'
import { MAP_CENTER as CENTER, MAP_STYLE as STYLE, MAP_ZOOM as ZOOM } from '@/lib/map-config'

/**
 * Die Karte.
 *
 * Bis Zoom 15 gibt es einen Punkt je Ort. Ab Zoom 15 kommen die Umrisse der
 * Anlagen und die Einzelobjekte dazu, damit man sieht, wo auf dem Gelaende
 * der Fussballplatz und wo die Tischtennisplatte steht. Ein Klick auf ein
 * Einzelobjekt fuehrt trotzdem zum Ort, mit der Sportart vorausgewaehlt.
 */

const SOURCE = 'places'
const DETAIL_ZOOM = 15
const EMPTY = { type: 'FeatureCollection' as const, features: [] }

type Area = { name: string; south: number; west: number; north: number; east: number }

export default function MapView({
  initialFilter = [],
  filterSource = 'none',
}: {
  /** Vorauswahl der Ausstattung, etwa aus den Sportarten im Profil. */
  initialFilter?: string[]
  filterSource?: 'none' | 'profile'
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)
  const readyRef = useRef(false)
  const filterRef = useRef<string[]>(initialFilter)
  // Standard: nur oeffentliche Plaetze. Schulhoefe, Vereinsgelaende und
  // kostenpflichtige Anlagen sind zuschaltbar.
  const accessRef = useRef<string[]>(['public'])
  const areasRef = useRef<Area[] | null>(null)

  const [active, setActive] = useState<string[]>(initialFilter)
  const [access, setAccess] = useState<string[]>(['public'])
  const [showAll, setShowAll] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [outside, setOutside] = useState<string | null>(null)

  // Liegt die Kartenmitte in einem importierten Gebiet? Sonst Hinweis.
  const checkCoverage = useCallback(async () => {
    const map = mapRef.current
    if (!map) return
    if (!areasRef.current) {
      try {
        const res = await fetch('/api/coverage')
        areasRef.current = res.ok ? ((await res.json()).areas as Area[]) : []
      } catch {
        areasRef.current = []
      }
    }
    const areas = areasRef.current
    const c = map.getCenter()
    const inside = areas.some(
      (a) => c.lat >= a.south && c.lat <= a.north && c.lng >= a.west && c.lng <= a.east,
    )
    setOutside(
      inside || areas.length === 0
        ? null
        : `Für diesen Bereich ist noch nichts geladen. Bisher: ${areas.map((a) => a.name).join(', ')}.`,
    )
  }, [])

  const load = useCallback(async () => {
    const map = mapRef.current
    if (!map || !readyRef.current) return

    const b = map.getBounds()
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(',')
    const params = new URLSearchParams({ bbox })
    if (filterRef.current.length > 0) params.set('features', filterRef.current.join(','))
    params.set('access', accessRef.current.join(','))
    if (map.getZoom() >= DETAIL_ZOOM) params.set('detail', '1')

    setLoading(true)
    try {
      const res = await fetch(`/api/places?${params}`)
      if (!res.ok) return
      const data = await res.json()
      const src = map.getSource(SOURCE) as GeoJSONSource | undefined
      src?.setData(data)
      setCount(
        data.features.filter((f: { properties: { kind: string } }) => f.properties.kind === 'place')
          .length,
      )
    } catch {
      // Netzfehler. Die Karte bleibt stehen, was besser ist als ein Absturz.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = new MlMap({
      container: containerRef.current,
      style: STYLE,
      center: CENTER,
      zoom: ZOOM,
    })
    mapRef.current = map

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(
      new GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        // KONZEPT.md L4: die Ortung zentriert nur die Karte. Der Standort des
        // Nutzers wird nirgends gespeichert und nirgends hingeschickt.
        trackUserLocation: false,
      }),
      'top-right',
    )

    map.on('load', () => {
      map.addSource(SOURCE, { type: 'geojson', data: EMPTY })

      // Dieselben Symbole wie in der Legende: jedes Emoji wird einmal auf eine
      // Leinwand gemalt und als Bild registriert. Der Kartenstil selbst kennt
      // keine Emoji-Schrift.
      for (const f of FEATURES) {
        if (map.hasImage(f.key)) continue
        const c = document.createElement('canvas')
        c.width = 48
        c.height = 48
        const ctx = c.getContext('2d')
        if (!ctx) continue
        ctx.font = '34px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(f.emoji, 24, 26)
        map.addImage(f.key, ctx.getImageData(0, 0, 48, 48), { pixelRatio: 2 })
      }

      // Umriss einer Anlage: leicht gefuellt, mit Rand.
      map.addLayer({
        id: 'outline-fill',
        type: 'fill',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'outline'],
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.12 },
      })
      map.addLayer({
        id: 'outline-line',
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'outline'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.8 },
      })

      // Ein Punkt je Ort: weisse Scheibe mit farbigem Rand, das Symbol darauf.
      // Groesser und dickerer Rand, wenn dort etwas geplant ist.
      map.addLayer({
        id: 'places-dot',
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'place'],
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            ['case', ['>', ['get', 'upcoming'], 0], 6, 4],
            16,
            ['case', ['>', ['get', 'upcoming'], 0], 15, 12],
          ],
          'circle-stroke-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            ['case', ['>', ['get', 'upcoming'], 0], 3, 2],
            16,
            ['case', ['>', ['get', 'upcoming'], 0], 4, 2.5],
          ],
          'circle-stroke-color': ['get', 'color'],
          'circle-opacity': 0.95,
        },
      })

      // Das Sportsymbol auf dem Punkt, sobald man nah genug dran ist.
      map.addLayer({
        id: 'places-icon',
        type: 'symbol',
        source: SOURCE,
        minzoom: 13,
        filter: ['all', ['==', ['get', 'kind'], 'place'], ['!=', ['get', 'icon'], '']],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.45, 16, 0.75],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })

      // Einzelobjekte eines Sammelorts, nur nah dran.
      map.addLayer({
        id: 'members-dot',
        type: 'circle',
        source: SOURCE,
        minzoom: DETAIL_ZOOM,
        filter: ['==', ['get', 'kind'], 'member'],
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 7, 18, 11],
          'circle-stroke-width': 2,
          'circle-stroke-color': ['get', 'color'],
          'circle-opacity': 0.95,
        },
      })
      map.addLayer({
        id: 'members-icon',
        type: 'symbol',
        source: SOURCE,
        minzoom: DETAIL_ZOOM,
        filter: ['==', ['get', 'kind'], 'member'],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.45, 18, 0.7],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })

      // Stueckzahl am Einzelsymbol: "×4" an vier Tischtennisplatten.
      map.addLayer({
        id: 'members-count',
        type: 'symbol',
        source: SOURCE,
        minzoom: DETAIL_ZOOM,
        filter: ['all', ['==', ['get', 'kind'], 'member'], ['>', ['get', 'count'], 1]],
        layout: {
          'text-field': ['concat', '×', ['to-string', ['get', 'count']]],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10,
          'text-offset': [1.0, -0.9],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#111827',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      })

      // Zahl der anstehenden Events als kleines Abzeichen oben rechts am Punkt.
      // Die Schrift muss eine sein, die der Kartenstil auch liefert.
      map.addLayer({
        id: 'places-count',
        type: 'symbol',
        source: SOURCE,
        filter: ['all', ['==', ['get', 'kind'], 'place'], ['>', ['get', 'upcoming'], 0]],
        layout: {
          'text-field': ['to-string', ['get', 'upcoming']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11,
          'text-offset': [0.9, -0.9],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#15803d',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      })

      readyRef.current = true
      void load()
      void checkCoverage()
    })

    map.on('moveend', () => {
      void load()
      void checkCoverage()
    })

    // Ohne diese Zeile stirbt die Karte still.
    map.on('error', (e) => {
      console.error('MapLibre:', e.error?.message ?? e)
    })

    const showPlacePopup = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f) return
      const p = f.properties as Record<string, string | number | boolean>
      const keys = String(p.features ?? '')
        .split(',')
        .filter(Boolean)
      let counts: Record<string, number> = {}
      try {
        counts = JSON.parse(String(p.counts ?? '{}'))
      } catch {
        counts = {}
      }
      const known = keys
        .map((k) => FEATURES.find((x) => x.key === k))
        .filter((x): x is Feature => Boolean(x))

      const labels = known
        .map((x) => `${x.emoji} ${x.label}${(counts[x.key] ?? 0) > 1 ? ` ×${counts[x.key]}` : ''}`)
        .join(' · ')

      // Sportart direkt waehlen: ein Klick auf den Sammelort, dann die Sportart.
      const chips = known
        .map(
          (x) =>
            `<a href="/events/neu?place=${p.id}&activity=${encodeURIComponent(x.label)}" ` +
            `style="display:inline-block;margin:4px 4px 0 0;padding:2px 8px;border:1px solid #e5e7eb;border-radius:999px;font-size:12px;color:#111827">${x.emoji} ${x.label}</a>`,
        )
        .join('')

      const upcoming = Number(p.upcoming ?? 0)
      const html =
        `<div style="min-width:210px;max-width:280px">` +
        `<div style="font-weight:600;margin-bottom:2px">${escapeHtml(String(p.name))}</div>` +
        `<div style="font-size:12px;color:#6b7280">${labels || 'Ausstattung noch nicht erfasst'}</div>` +
        (p.access && p.access !== 'public'
          ? `<div style="font-size:12px;color:#b45309;margin-top:4px">${
              p.access === 'school'
                ? 'Schulgelände, oft nur außerhalb der Schulzeit'
                : p.access === 'club'
                  ? 'Vereinsgelände, meist nur für Mitglieder'
                  : 'Kostenpflichtig'
            }</div>`
          : '') +
        (upcoming > 0
          ? `<div style="font-size:12px;color:#16a34a;margin-top:4px">${upcoming} ${upcoming === 1 ? 'Termin' : 'Termine'} geplant</div>`
          : '') +
        (chips
          ? `<div style="font-size:11px;color:#6b7280;margin-top:8px">Verabreden für:</div><div>${chips}</div>`
          : '') +
        `<a href="/orte/${p.id}" style="display:inline-block;margin-top:8px;font-size:13px;color:#16a34a;font-weight:600">Ort ansehen →</a>` +
        `</div>`

      new Popup({ offset: 12, closeButton: false, maxWidth: '300px' })
        .setLngLat(e.lngLat)
        .setHTML(html)
        .addTo(map)
    }

    const showMemberPopup = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f) return
      const p = f.properties as Record<string, string>
      const html =
        `<div style="min-width:200px">` +
        `<div style="font-weight:600">${escapeHtml(p.label)}</div>` +
        `<div style="font-size:12px;color:#6b7280">${escapeHtml(p.name)}</div>` +
        `<a href="/events/neu?place=${p.id}&activity=${encodeURIComponent(p.activity)}" ` +
        `style="display:inline-block;margin-top:8px;font-size:13px;color:#16a34a;font-weight:600">Hier ${escapeHtml(p.activity)} verabreden →</a><br>` +
        `<a href="/orte/${p.id}?sport=${encodeURIComponent(p.feature)}" style="display:inline-block;margin-top:4px;font-size:12px;color:#6b7280">Ort ansehen</a>` +
        `</div>`
      new Popup({ offset: 10, closeButton: false }).setLngLat(e.lngLat).setHTML(html).addTo(map)
    }

    map.on('click', 'places-dot', showPlacePopup)
    map.on('click', 'places-icon', showPlacePopup)
    map.on('click', 'members-dot', showMemberPopup)
    map.on('click', 'members-icon', showMemberPopup)
    for (const layer of ['places-dot', 'places-icon', 'members-dot', 'members-icon']) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }

    // Das Suchfeld schickt den gewaehlten Ort hierher.
    const onFly = (ev: Event) => {
      const d = (ev as CustomEvent<{ lat: number; lon: number }>).detail
      if (!d) return
      map.flyTo({ center: [d.lon, d.lat], zoom: 16.5, essential: true })
    }
    window.addEventListener('s2g:flyto', onFly)

    return () => {
      window.removeEventListener('s2g:flyto', onFly)
      map.remove()
      mapRef.current = null
      readyRef.current = false
    }
  }, [load, checkCoverage])

  function toggle(key: string) {
    setActive((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
      filterRef.current = next
      void load()
      return next
    })
  }

  function reset() {
    setActive([])
    filterRef.current = []
    void load()
  }

  function toggleAccess(key: string) {
    setAccess((prev) => {
      // 'public' laesst sich nicht abwaehlen. Sonst waere die Karte leer und
      // niemand wuesste warum.
      const next =
        key === 'public'
          ? prev
          : prev.includes(key)
            ? prev.filter((k) => k !== key)
            : [...prev, key]
      accessRef.current = next
      void load()
      return next
    })
  }

  const visible = showAll
    ? FEATURES
    : [...PRIMARY_FEATURES, ...SECONDARY_FEATURES.filter((f) => active.includes(f.key))]

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line p-3">
        {visible.map((f) => {
          const on = active.includes(f.key)
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => toggle(f.key)}
              aria-pressed={on}
              className={
                'rounded-full border px-2.5 py-1 text-xs transition ' +
                (on
                  ? 'border-transparent bg-ink text-white'
                  : 'border-line bg-surface text-muted hover:border-ink hover:text-ink')
              }
            >
              {f.emoji} {f.label}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="rounded-full px-2.5 py-1 text-xs text-muted underline"
        >
          {showAll ? 'weniger' : `mehr (${SECONDARY_FEATURES.length})`}
        </button>
        {active.length > 0 && (
          <button type="button" onClick={reset} className="ml-1 text-xs text-muted underline">
            alle zeigen
          </button>
        )}
      </div>

      {filterSource === 'profile' && active.length > 0 && (
        <p className="border-b border-line bg-canvas px-3 py-1.5 text-xs text-muted">
          Gefiltert nach den Sportarten in deinem Profil. "Alle zeigen" hebt das auf.
        </p>
      )}

      {/* Zugaenglichkeit. Oeffentlich ist immer an, der Rest zuschaltbar. */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
        <span className="mr-1 text-xs text-muted">Zeigen:</span>
        {ACCESS_LEVELS.map((a) => {
          const on = access.includes(a.key)
          const locked = a.key === 'public'
          return (
            <button
              key={a.key}
              type="button"
              onClick={() => toggleAccess(a.key)}
              aria-pressed={on}
              disabled={locked}
              title={locked ? 'Immer sichtbar' : a.hint}
              className={
                'rounded-full border px-2.5 py-1 text-xs transition ' +
                (on
                  ? 'border-transparent bg-brand text-white'
                  : 'border-line bg-surface text-muted hover:border-ink hover:text-ink') +
                (locked ? ' cursor-default opacity-90' : '')
              }
            >
              {on ? '✓ ' : '+ '}
              {a.label}
            </button>
          )
        })}
      </div>

      <div ref={containerRef} className="h-[420px] w-full sm:h-[520px]" />

      <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-xs text-muted">
        <span>
          {loading
            ? 'lädt …'
            : count === null
              ? 'Karte wird geladen'
              : `${count} ${count === 1 ? 'Ort' : 'Orte'} im Ausschnitt${active.length > 0 ? ', gefiltert' : ''}`}
        </span>
        <span className={outside ? 'font-medium text-amber-800' : ''}>
          {outside ?? 'Näher ran: dann siehst du Umrisse und einzelne Plätze einer Anlage.'}
        </span>
      </div>
    </div>
  )
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
