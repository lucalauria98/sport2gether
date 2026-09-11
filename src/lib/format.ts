const TZ = 'Europe/Berlin'

export function toDate(v: unknown): Date {
  return v instanceof Date ? v : new Date(String(v))
}

const dayFmt = new Intl.DateTimeFormat('de-DE', {
  timeZone: TZ,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
})

const timeFmt = new Intl.DateTimeFormat('de-DE', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
})

const fullFmt = new Intl.DateTimeFormat('de-DE', {
  timeZone: TZ,
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDay(v: unknown): string {
  return dayFmt.format(toDate(v))
}

export function formatTime(v: unknown): string {
  return timeFmt.format(toDate(v))
}

export function formatFull(v: unknown): string {
  return `${fullFmt.format(toDate(v))} Uhr`
}

/** Kurzform fuer Listen: "Di 09.09., 19:00 Uhr" */
export function formatShort(v: unknown): string {
  return `${formatDay(v)}, ${formatTime(v)} Uhr`
}

/** "in 2 Stunden", "morgen", "vor 3 Tagen" */
export function formatRelative(v: unknown): string {
  const d = toDate(v)
  const diffMin = Math.round((d.getTime() - Date.now()) / 60_000)
  const abs = Math.abs(diffMin)
  const rtf = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' })

  if (abs < 60) return rtf.format(diffMin, 'minute')
  if (abs < 60 * 24) return rtf.format(Math.round(diffMin / 60), 'hour')
  return rtf.format(Math.round(diffMin / (60 * 24)), 'day')
}

/** Wandelt einen Wert aus <input type="datetime-local"> in einen Date um. */
export function parseLocalInput(value: string): Date | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Fuellt <input type="datetime-local"> vor. */
export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  )
}
