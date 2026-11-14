import { queryOne } from './db'

/**
 * Zielgruppe eines Termins (KONZEPT.md E24): fuer welche Geschlechter und
 * welches Alter. Leer heisst: fuer alle. Die Angaben zur Person sind
 * freiwillig, ungeprueft und nur fuer diese Pruefung da. Andere sehen sie
 * nicht.
 */

export const GENDERS = ['female', 'male', 'diverse'] as const
export type Gender = (typeof GENDERS)[number]

const GENDER_PLURAL: Record<Gender, string> = { female: 'Frauen', male: 'Männer', diverse: 'diverse Menschen' }

export const MIN_AGE = 16
export const MAX_AGE = 99

export type Audience = {
  for_genders: string[] | null
  min_age: number | null
  max_age: number | null
}

export type PersonFacts = { gender: string | null; birth_year: number | null }

export function hasAudience(a: Audience): boolean {
  return a.for_genders !== null || a.min_age !== null || a.max_age !== null
}

/** "Nur für Frauen, 25 bis 40 Jahre", "Ab 30 Jahren", null ohne Zielgruppe */
export function audienceLabel(a: Audience): string | null {
  const parts: string[] = []
  if (a.for_genders && a.for_genders.length > 0) {
    const names = a.for_genders.map((g) => GENDER_PLURAL[g as Gender] ?? g)
    parts.push(`Nur für ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`}`)
  }
  if (a.min_age !== null && a.max_age !== null) parts.push(`${a.min_age} bis ${a.max_age} Jahre`)
  else if (a.min_age !== null) parts.push(`ab ${a.min_age} Jahren`)
  else if (a.max_age !== null) parts.push(`bis ${a.max_age} Jahre`)
  if (parts.length === 0) return null
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Alter nach Geburtsjahr, auf ein Jahr genau. */
export function ageFrom(birthYear: number, now: Date = new Date()): number {
  return now.getFullYear() - birthYear
}

/**
 * Passt die Person zur Zielgruppe? null wenn ja, sonst ein Satz, der sagt,
 * was fehlt oder warum nicht.
 */
export function audienceProblem(a: Audience, person: PersonFacts | null, now: Date = new Date()): string | null {
  const label = audienceLabel(a)
  if (!label) return null
  if (a.for_genders && a.for_genders.length > 0) {
    if (!person?.gender) return `${label}. Gib dafür im Profil unter „Über dich“ dein Geschlecht an.`
    if (!a.for_genders.includes(person.gender)) return `${label}.`
  }
  if (a.min_age !== null || a.max_age !== null) {
    if (!person?.birth_year) return `${label}. Gib dafür im Profil unter „Über dich“ dein Geburtsjahr an.`
    const age = ageFrom(person.birth_year, now)
    if ((a.min_age !== null && age < a.min_age) || (a.max_age !== null && age > a.max_age)) return `${label}.`
  }
  return null
}

function ageValue(v: unknown): number | null | 'bad' {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isInteger(n) && n >= MIN_AGE && n <= MAX_AGE ? n : 'bad'
}

/** Zielgruppe aus der Eingabe. Alle drei Geschlechter heisst: alle. */
export function parseAudience(raw: Record<string, unknown>):
  | { ok: true; audience: Audience }
  | { ok: false; error: string; field: string } {
  let genders: string[] | null = null
  if (raw.for_genders !== undefined && raw.for_genders !== null) {
    if (!Array.isArray(raw.for_genders) || !raw.for_genders.every((g) => (GENDERS as readonly string[]).includes(String(g)))) {
      return { ok: false, error: 'Ungültige Zielgruppe.', field: 'audience' }
    }
    const set = [...new Set(raw.for_genders.map(String))]
    genders = set.length === 0 || set.length === GENDERS.length ? null : GENDERS.filter((g) => set.includes(g))
  }
  const min = ageValue(raw.min_age)
  const max = ageValue(raw.max_age)
  if (min === 'bad' || max === 'bad') {
    return { ok: false, error: `Das Alter muss zwischen ${MIN_AGE} und ${MAX_AGE} liegen.`, field: 'audience' }
  }
  if (min !== null && max !== null && min > max) {
    return { ok: false, error: 'Das Mindestalter kann nicht über dem Höchstalter liegen.', field: 'audience' }
  }
  return { ok: true, audience: { for_genders: genders, min_age: min, max_age: max } }
}

/** Geburtsjahr pruefen: ab 16 (Nutzungsbedingungen, E16), nicht vor 1920. */
export function parseBirthYear(v: unknown, now: Date = new Date()): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v === null || v === undefined || v === '') return { ok: true, value: null }
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1920 || n > now.getFullYear()) return { ok: false, error: 'Ungültiges Geburtsjahr.' }
  if (ageFrom(n, now) < MIN_AGE) return { ok: false, error: `Die App ist ab ${MIN_AGE} Jahren.` }
  return { ok: true, value: n }
}

export async function personFacts(userId: string): Promise<PersonFacts | null> {
  return queryOne<PersonFacts>('select gender, birth_year from app_user where id = $1', [userId])
}

/** Darf diese Person zusagen? null wenn ja. Wer angelegt hat, darf immer. */
export async function joinProblem(
  ev: { creator_id: string | null; for_genders?: string[] | null; min_age?: number | null; max_age?: number | null },
  userId: string,
): Promise<string | null> {
  if (ev.creator_id === userId) return null
  const a = { for_genders: ev.for_genders ?? null, min_age: ev.min_age ?? null, max_age: ev.max_age ?? null }
  if (!hasAudience(a)) return null
  return audienceProblem(a, await personFacts(userId))
}
