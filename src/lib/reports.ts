import { z } from 'zod'
import { exec } from './db'
import { checkLimit } from './limits'

/**
 * Melden (KONZEPT.md E11: Pflicht, sobald Nutzer Text erzeugen koennen).
 * Webseite und App nutzen dieselbe Funktion. Ohne Konto ist Melden erlaubt.
 */

export const REPORT_TARGETS = ['place', 'event', 'comment', 'user'] as const
export type ReportTarget = (typeof REPORT_TARGETS)[number]

export async function createReport(
  user: { id: string; is_admin: boolean } | null,
  targetType: string,
  targetId: string,
  rawReason: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!(REPORT_TARGETS as readonly string[]).includes(targetType)) {
    return { ok: false, error: 'Das lässt sich nicht melden.', status: 400 }
  }
  if (!z.uuid().safeParse(targetId).success) {
    return { ok: false, error: 'Das lässt sich nicht melden.', status: 400 }
  }
  const reason = rawReason.trim().slice(0, 1000)
  if (reason.length === 0) {
    return { ok: false, error: 'Bitte schreib kurz, was nicht stimmt.', status: 400 }
  }

  // Ohne Konto gibt es nichts, woran man zaehlen koennte.
  if (user) {
    const limit = await checkLimit(user, 'report')
    if (limit) return { ok: false, error: limit, status: 429 }
  }

  await exec(
    `insert into report (target_type, target_id, reporter_id, reason)
     values ($1, $2, $3, $4)`,
    [targetType, targetId, user?.id ?? null, reason],
  )
  return { ok: true }
}
