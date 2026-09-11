'use client'

import { useEffect, useRef } from 'react'
import { Map as MlMap, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MAP_STYLE as STYLE } from '@/lib/map-config'

/** Kleine Karte mit genau einem Punkt. Fuer die Ortsseite. */
export default function PlaceMap({
  lat,
  lon,
  color = '#16a34a',
}: {
  lat: number
  lon: number
  color?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)

  useEffect(() => {
    if (!ref.current || mapRef.current) return

    const map = new MlMap({
      container: ref.current,
      style: STYLE,
      center: [lon, lat],
      zoom: 16,
      // Auf 320 Pixel Breite wuerde der volle Quellenhinweis die halbe Karte
      // verdecken. Kompakt zeigt nur das i, ausklappbar.
      attributionControl: { compact: true },
    })
    mapRef.current = map

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    new Marker({ color }).setLngLat([lon, lat]).addTo(map)

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [lat, lon, color])

  return <div ref={ref} className="h-64 w-full rounded-xl border border-line" />
}
