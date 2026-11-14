import { queryOne } from './db'

/**
 * Grenzen gegen Spam (KONZEPT.md E3). Pro Konto, gezaehlt in der Datenbank,
 * nicht im Speicher einer Instanz. Hier anpassen, sonst nirgends.
 * Admins sind ausgenommen.
 */
export const LIMITS = {
  place: { max: 5, windowHours: 24, label: 'neue Orte', per: 'Tag' },
  event: { max: 10, windowHours: 24, label: 'Termine', per: 'Tag' },
  // Gruppenchat (E21): ein lebhafter Chat braucht mehr als ein Kommentarstrang
  comment: { max: 60, windowHours: 1, label: 'Nachrichten', per: 'Stunde' },
  report: { max: 20, windowHours: 24, label: 'Meldungen', per: 'Tag' },
  feedback: { max: 10, windowHours: 24, label: 'Ideen', per: 'Tag' },
} as const

export type LimitKind = keyof typeof LIMITS

// Feste SQL-Texte, nichts davon kommt von aussen.
const COUNT_SQL: Record<LimitKind, string> = {
  place: `select count(*)::int as n from place
           where created_by = $1 and source = 'user' and not is_meetpoint
             and created_at > now() - make_interval(hours => $2)`,
  // Von einer Serie erzeugte Termine zaehlen nicht, nur der erste (E13).
  event: `select count(*)::int as n from event
           where creator_id = $1 and coalesce(series_index, 0) = 0
             and created_at > now() - make_interval(hours => $2)`,
  // Geloeschte Kommentare zaehlen mit, sonst waere die Grenze umgehbar.
  comment: `select count(*)::int as n from comment
             where user_id = $1 and created_at > now() - make_interval(hours => $2)`,
  report: `select count(*)::int as n from report
            where reporter_id = $1 and created_at > now() - make_interval(hours => $2)`,
  feedback: `select count(*)::int as n from feedback
              where user_id = $1 and created_at > now() - make_interval(hours => $2)`,
}

/** Verstaendliche Meldung, wenn die Grenze erreicht ist. */
export function limitMessage(kind: LimitKind): string {
  const l = LIMITS[kind]
  return `Das war für den Moment zu viel: Höchstens ${l.max} ${l.label} pro ${l.per} sind möglich. Versuch es später noch einmal.`
}

/**
 * Gibt die Fehlermeldung zurueck, wenn das Konto sein Limit erreicht hat,
 * sonst null. Admins werden nie begrenzt.
 */
export async function checkLimit(
  user: { id: string; is_admin: boolean },
  kind: LimitKind,
): Promise<string | null> {
  if (user.is_admin) return null
  const l = LIMITS[kind]
  const row = await queryOne<{ n: number }>(COUNT_SQL[kind], [user.id, l.windowHours])
  return (row?.n ?? 0) >= l.max ? limitMessage(kind) : null
}
