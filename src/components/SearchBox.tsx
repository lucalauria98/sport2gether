'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { formatShort } from '@/lib/format'

type PlaceHit = {
  id: string
  name: string
  street: string | null
  lat: number
  lon: number
  summary: string
}
type EventHit = {
  id: string
  title: string | null
  activity: string
  starts_at: string
  place_name: string
}

/**
 * Suchfeld fuer Orte und Termine.
 *
 * Auf der Startseite springt die Karte zum gewaehlten Ort. Als Auswahl beim
 * Anlegen eines Termins liefert es den Ort an den Aufrufer.
 */
export default function SearchBox({
  mode = 'all',
  placeholder = 'Ort, Straße oder Sportart suchen …',
  onPickPlace,
  autoFocus = false,
}: {
  mode?: 'all' | 'places'
  placeholder?: string
  onPickPlace?: (p: PlaceHit) => void
  autoFocus?: boolean
}) {
  const [q, setQ] = useState('')
  const [places, setPlaces] = useState<PlaceHit[]>([])
  const [events, setEvents] = useState<EventHit[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setPlaces([])
      setEvents([])
      return
    }
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}&mode=${mode}`)
        if (!res.ok) return
        const data = await res.json()
        setPlaces(data.places ?? [])
        setEvents(data.events ?? [])
        setOpen(true)
      } finally {
        setLoading(false)
      }
    }, 200)
    return () => clearTimeout(t)
  }, [q, mode])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  function pick(p: PlaceHit) {
    setOpen(false)
    setQ(p.name)
    if (onPickPlace) {
      onPickPlace(p)
    } else {
      // Die Karte hoert auf dieses Ereignis und fliegt hin.
      window.dispatchEvent(new CustomEvent('s2g:flyto', { detail: { lat: p.lat, lon: p.lon } }))
    }
  }

  const nothing = open && !loading && places.length === 0 && events.length === 0

  return (
    <div ref={boxRef} className="relative">
      <input
        type="search"
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => (places.length || events.length) && setOpen(true)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 outline-none focus:border-ink"
      />

      {open && (places.length > 0 || events.length > 0 || nothing) && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-lg">
          {nothing && <p className="px-4 py-3 text-sm text-muted">Nichts gefunden.</p>}

          {places.length > 0 && (
            <ul>
              <li className="px-4 pt-2 text-xs font-semibold tracking-wide text-muted uppercase">
                Orte
              </li>
              {places.map((p) => (
                <li key={p.id} className="flex items-center gap-2 px-2">
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    className="flex-1 rounded-lg px-2 py-2 text-left transition hover:bg-canvas"
                  >
                    <span className="block text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted">
                      {[p.street, p.summary].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  {!onPickPlace && (
                    <Link
                      href={`/orte/${p.id}`}
                      className="shrink-0 rounded-lg px-2 py-1 text-xs text-brand hover:underline"
                    >
                      öffnen
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}

          {events.length > 0 && (
            <ul className="border-t border-line">
              <li className="px-4 pt-2 text-xs font-semibold tracking-wide text-muted uppercase">
                Termine
              </li>
              {events.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/events/${e.id}`}
                    className="block px-4 py-2 transition hover:bg-canvas"
                    onClick={() => setOpen(false)}
                  >
                    <span className="block text-sm font-medium">{e.title?.trim() || e.activity}</span>
                    <span className="block text-xs text-muted">
                      {e.place_name} · {formatShort(e.starts_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
