import { NextResponse } from 'next/server'
import { exec } from '@/lib/db'
import { checkLimit } from '@/lib/limits'
import { apiError, apiUser, readJson } from '@/lib/api-v1'

/**
 * Ideen und Feedback aus der App. Wird gesammelt und in Schueben
 * ausgewertet (npm run feedback), nicht einzeln beantwortet.
 */
export async function POST(request: Request) {
  const user = await apiUser(request)
  const body = await readJson(request)
  const text = String(body.text ?? '').trim().slice(0, 4000)
  if (text.length < 3) return apiError('Schreib uns kurz, was du dir wünschst.', 400, 'text')

  if (user) {
    const limit = await checkLimit(user, 'feedback')
    if (limit) return apiError(limit, 429)
  }
  const version = String(body.app_version ?? '').slice(0, 40) || null
  await exec('insert into feedback (user_id, text, app_version) values ($1, $2, $3)', [
    user?.id ?? null,
    text,
    version,
  ])
  return NextResponse.json({ ok: true }, { status: 201 })
}
