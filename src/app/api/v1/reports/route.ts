import { NextResponse } from 'next/server'
import { createReport } from '@/lib/reports'
import { apiError, apiUser, readJson } from '@/lib/api-v1'

/** Etwas melden. Geht auch ohne Anmeldung, wie auf der Webseite. */
export async function POST(request: Request) {
  const user = await apiUser(request)
  const body = await readJson(request)
  const result = await createReport(
    user,
    String(body.target_type ?? ''),
    String(body.target_id ?? ''),
    String(body.reason ?? ''),
  )
  if (!result.ok) return apiError(result.error, result.status)
  return NextResponse.json({ ok: true }, { status: 201 })
}
