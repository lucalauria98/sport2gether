import { NextResponse } from 'next/server'
import { exec } from '@/lib/db'
import { apiError, apiUser, readJson } from '@/lib/api-v1'

/**
 * Fehlende Aktivitaet vorschlagen. Die Liste bleibt fest und wird zentral
 * ergaenzt (KONZEPT.md E4), wie beim Vorschlagsfeld der Webseite.
 */
export async function POST(request: Request) {
  const user = await apiUser(request)
  const body = await readJson(request)
  const text = String(body.text ?? '').trim().slice(0, 120)
  if (text.length < 2) return apiError('Bitte schreib, was fehlt.', 400, 'text')

  await exec('insert into activity_suggestion (user_id, text) values ($1, $2)', [user?.id ?? null, text])
  return NextResponse.json({ ok: true }, { status: 201 })
}
