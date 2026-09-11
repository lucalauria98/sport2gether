'use client'

import { useEffect, useRef, useState } from 'react'

export type TagOption = { key: string; label: string; emoji?: string }

/**
 * Eingeben statt Ankreuzen.
 *
 * Man tippt "fu", bekommt "Fußball" vorgeschlagen, waehlt mit Enter oder
 * Klick, und der Eintrag erscheint als Chip. Die Auswahl wandert als
 * versteckte Felder mit dem Formular. Die Liste bleibt fest (KONZEPT.md E4),
 * nur der Weg hinein ist kuerzer.
 */
export default function TagPicker({
  name,
  options,
  value,
  onChange,
  placeholder = 'Eingeben, etwa Fußball, Basketball, Tischtennis …',
  counts,
  onCountChange,
}: {
  name: string
  options: readonly TagOption[]
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  /** Optional: Stueckzahl je Eintrag bearbeitbar machen */
  counts?: Record<string, number>
  onCountChange?: (key: string, n: number) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const boxRef = useRef<HTMLDivElement>(null)

  const term = q.trim().toLowerCase()
  const hits = options
    .filter((o) => !value.includes(o.key))
    .filter((o) => term === '' || o.label.toLowerCase().includes(term) || o.key.includes(term))
    .slice(0, 8)

  useEffect(() => setCursor(0), [term])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  function add(key: string) {
    if (!value.includes(key)) onChange([...value, key])
    setQ('')
    setOpen(false)
  }

  function remove(key: string) {
    onChange(value.filter((k) => k !== key))
  }

  const byKey = new Map(options.map((o) => [o.key, o]))

  return (
    <div ref={boxRef} className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((k) => {
            const o = byKey.get(k)
            return (
              <span
                key={k}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas py-1 pr-1 pl-2.5 text-sm"
              >
                <input type="hidden" name={name} value={k} />
                {o?.emoji ? `${o.emoji} ` : ''}
                {o?.label ?? k}
                {counts && onCountChange && (
                  <input
                    type="number"
                    name={`count_${k}`}
                    min={1}
                    max={99}
                    value={counts[k] ?? 1}
                    onChange={(e) => onCountChange(k, Math.max(1, Number(e.target.value) || 1))}
                    className="ml-1 w-12 rounded border border-line bg-surface px-1 py-0.5 text-center text-xs"
                    title="Wie viele davon"
                  />
                )}
                <button
                  type="button"
                  onClick={() => remove(k)}
                  aria-label={`${o?.label ?? k} entfernen`}
                  className="ml-0.5 rounded-full px-1.5 text-muted hover:bg-line hover:text-ink"
                >
                  ×
                </button>
              </span>
            )
          })}
        </div>
      )}

      <div className="relative">
        <input
          type="text"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setCursor((c) => Math.min(c + 1, hits.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setCursor((c) => Math.max(c - 1, 0))
            } else if (e.key === 'Enter') {
              if (hits[cursor]) {
                e.preventDefault()
                add(hits[cursor].key)
              }
            } else if (e.key === 'Escape') {
              setOpen(false)
            } else if (e.key === 'Backspace' && q === '' && value.length > 0) {
              remove(value[value.length - 1]!)
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-ink"
        />
        {open && hits.length > 0 && (
          <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-surface shadow-lg">
            {hits.map((o, i) => (
              <li key={o.key}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => add(o.key)}
                  className={
                    'block w-full px-3 py-2 text-left text-sm transition ' +
                    (i === cursor ? 'bg-canvas' : 'hover:bg-canvas')
                  }
                >
                  {o.emoji ? `${o.emoji} ` : ''}
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && term !== '' && hits.length === 0 && (
          <p className="absolute z-20 mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-muted shadow-lg">
            Nichts gefunden. Fehlt etwas? Schlag es im Profil vor.
          </p>
        )}
      </div>
    </div>
  )
}
