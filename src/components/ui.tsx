import Link from 'next/link'
import { feature } from '@/lib/activities'
import { formatShort } from '@/lib/format'
import type { EventWithPlace } from '@/lib/events'

export function FeatureBadges({
  keys,
  counts = {},
}: {
  keys: string[]
  /** Stueckzahl je Ausstattung. Elf Tennisplaetze zeigen "Tennis ×11". */
  counts?: Record<string, number>
}) {
  if (keys.length === 0) {
    return <span className="text-sm text-muted">Ausstattung noch nicht erfasst</span>
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {keys.map((k) => {
        const f = feature(k)
        const n = counts[k] ?? 0
        return (
          <span
            key={k}
            className="rounded-full border border-line bg-canvas px-2.5 py-1 text-xs text-ink"
          >
            {f ? `${f.emoji} ${f.label}` : k}
            {n > 1 && <span className="ml-1 text-muted">×{n}</span>}
          </span>
        )
      })}
    </div>
  )
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-5 ${className}`}>
      {children}
    </section>
  )
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">{children}</h2>
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
      {children}
    </p>
  )
}

export function EventCard({
  event,
  going,
  showPlace = true,
}: {
  event: EventWithPlace
  going?: { going: number; waiting: number }
  showPlace?: boolean
}) {
  const cancelled = event.status === 'cancelled'
  const title = event.title?.trim() || event.activity

  return (
    <Link
      href={`/events/${event.id}`}
      className="block rounded-xl border border-line bg-surface p-4 transition hover:border-ink"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`truncate font-semibold ${cancelled ? 'text-muted line-through' : ''}`}>
            {title}
          </p>
          {showPlace && <p className="truncate text-sm text-muted">{event.place_name}</p>}
        </div>
        <span className="shrink-0 text-sm whitespace-nowrap text-muted">
          {formatShort(event.starts_at)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-canvas px-2 py-1 text-muted">{event.activity}</span>
        {cancelled ? (
          <span className="rounded-full bg-red-50 px-2 py-1 font-medium text-red-700">
            abgesagt
          </span>
        ) : going ? (
          <span className="rounded-full bg-canvas px-2 py-1 text-muted">
            {going.going} dabei
            {event.max_participants ? ` von ${event.max_participants}` : ''}
            {going.waiting > 0 ? ` · ${going.waiting} auf der Warteliste` : ''}
          </span>
        ) : null}
        {event.visibility === 'link' && (
          <span className="rounded-full bg-canvas px-2 py-1 text-muted">nur per Link</span>
        )}
      </div>
    </Link>
  )
}
