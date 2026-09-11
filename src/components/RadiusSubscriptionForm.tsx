'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { Map as MlMap, Marker, NavigationControl, GeolocateControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import TagPicker from './TagPicker'
import { createRadiusSubscriptionAction, type ActionState } from '@/lib/actions'
import { ACTIVITIES } from '@/lib/activities'
import { MAP_CENTER, MAP_STYLE } from '@/lib/map-config'

const initial: ActionState = {}

/**
 * Umkreis-Abo anlegen (KONZEPT.md E8): Punkt auf der Karte, Radius,
 * Aktivitaeten. "Fussball im Umkreis von 3 km um mein Zuhause."
 *
 * KONZEPT.md L4: der Punkt ist ein frei gewaehlter Mittelpunkt, kein
 * Aufenthaltsort. Die Ortung dient nur dazu, die Karte zu zentrieren.
 */
export default function RadiusSubscriptionForm() {
  const [state, action, pending] = useActionState(createRadiusSubscriptionAction, initial)
  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null)
  const [acts, setActs] = useState<string[]>([])

  useEffect(() => {
    if (!ref.current || mapRef.current) return
    const map = new MlMap({
      container: ref.current,
      style: MAP_STYLE,
      center: MAP_CENTER,
      zoom: 12,
      attributionControl: { compact: true },
    })
    mapRef.current = map
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(new GeolocateControl({ trackUserLocation: false }), 'top-right')
    map.on('click', (e) => {
      if (markerRef.current) markerRef.current.setLngLat(e.lngLat)
      else markerRef.current = new Marker({ color: '#2563eb' }).setLngLat(e.lngLat).addTo(map)
      setPos({ lat: e.lngLat.lat, lon: e.lngLat.lng })
    })
    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  return (
    <form action={action} className="space-y-3">
      <div ref={ref} className="h-56 w-full rounded-xl border border-line" />
      <p className="text-xs text-muted">
        {pos ? 'Mittelpunkt gesetzt. Tipp erneut, um ihn zu verschieben.' : 'Tipp auf die Karte, um den Mittelpunkt zu setzen.'}
      </p>
      <input type="hidden" name="lat" value={pos?.lat ?? ''} />
      <input type="hidden" name="lon" value={pos?.lon ?? ''} />

      <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
        <label className="text-sm">
          <span className="block font-medium">Umkreis</span>
          <select
            name="radius_m"
            defaultValue="3000"
            className="mt-1 rounded-lg border border-line bg-surface px-3 py-2"
          >
            <option value="1000">1 km</option>
            <option value="2000">2 km</option>
            <option value="3000">3 km</option>
            <option value="5000">5 km</option>
            <option value="10000">10 km</option>
          </select>
        </label>
        <div className="text-sm">
          <span className="block font-medium">
            Aktivitäten <span className="font-normal text-muted">(leer heißt alle)</span>
          </span>
          <div className="mt-1">
            <TagPicker
              name="activities"
              options={ACTIVITIES}
              value={acts}
              onChange={setActs}
              placeholder="Eingeben, etwa Fußball …"
            />
          </div>
        </div>
      </div>

      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.notice && <p className="text-sm text-green-800">{state.notice}</p>}

      <button
        type="submit"
        disabled={pending || !pos}
        className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? 'Moment …' : 'Umkreis abonnieren'}
      </button>
    </form>
  )
}
