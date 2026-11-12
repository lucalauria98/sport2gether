import { NextResponse } from 'next/server'
import { loadAppAreas, parseAreas, saveAppAreas } from '@/lib/areas'
import { apiError, readJson, requireApiUser } from '@/lib/api-v1'

/** Die Gegenden, fuer die man Nachrichten zu neuen Terminen bekommt. */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  return NextResponse.json({ areas: await loadAppAreas(user.id) })
}

/**
 * Ersetzt die Gegenden aus der App (gerundet). Leere Liste: keine
 * Nachrichten mehr. Abos der Webseite und gefolgte Orte bleiben.
 */
export async function PUT(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  const body = await readJson(request)
  const parsed = parseAreas(body.areas)
  if (!parsed.ok) return apiError(parsed.error, 400, 'areas')

  await saveAppAreas(user.id, parsed.areas)
  return NextResponse.json({ areas: await loadAppAreas(user.id) })
}
