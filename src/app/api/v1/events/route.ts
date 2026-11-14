import { NextResponse } from 'next/server'
import { getEvent, upcomingEvents } from '@/lib/events'
import { createEvent, createMeetpoint, deleteUnusedMeetpoint } from '@/lib/event-write'
import { maybeRefreshSeries } from '@/lib/series'
import { apiError, eventDetail, eventSummary, readJson, requireApiUser } from '@/lib/api-v1'

/**
 * Die naechsten oeffentlichen Termine, fuer den Tab "Termine" der App.
 * "Nur mit Link"-Termine und abgesagte Termine stehen hier nicht.
 */
export async function GET() {
  maybeRefreshSeries()
  const list = await upcomingEvents(50)
  const events = await Promise.all(
    list.map(async (e) => ({
      ...(await eventSummary(e)),
      place: { id: e.place_id, name: e.place_name },
    })),
  )
  return NextResponse.json({ events })
}

/**
 * Termin anlegen, mit denselben Regeln wie das Webformular. Ueberschneidet
 * er sich mit einem anderen am selben Ort, kommt 409 mit den Terminen zurueck
 * (KONZEPT.md E14). Mit force: true wird trotzdem angelegt.
 */
export async function POST(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  const body = await readJson(request)
  // "Nur mit Link" (E6): nicht auf der Karte und in keiner Liste, gedacht
  // etwa fuer Treffen bei jemandem zu Hause
  const raw = { ...body, visibility: body.visibility === 'link' ? 'link' : 'public' }
  // Wiederholung (E13) wie im Kalender: recurrence. Aeltere Form: repeat
  // "weekly" oder "biweekly", dazu repeat_days
  const repeat = body.repeat ?? null
  if (repeat !== null && repeat !== 'weekly' && repeat !== 'biweekly') {
    return apiError('Ungültige Wiederholung.', 400, 'repeat')
  }
  const recurrence =
    body.recurrence ??
    (repeat ? { freq: 'weekly', every: repeat === 'weekly' ? 1 : 2, weekdays: body.repeat_days ?? null } : null)
  // Statt eines Platzes ein frei gewaehlter Treffpunkt (E20)
  let placeId = String(body.place_id ?? '')
  let meetpointId: string | null = null
  if (!placeId && body.meetpoint) {
    const mp = await createMeetpoint(user.id, body.meetpoint)
    if (!mp.ok) return apiError(mp.error, 400, mp.field)
    placeId = meetpointId = mp.id
  }
  // An einem neuen Treffpunkt kann es keine Ueberschneidung geben
  const force = body.force === true || meetpointId !== null
  const result = await createEvent(user, placeId, raw, force, recurrence)
  if (!result.ok && meetpointId) await deleteUnusedMeetpoint(meetpointId)

  if (!result.ok) {
    if ('conflicts' in result) {
      return NextResponse.json(
        {
          error: 'Hier ist zu der Zeit schon etwas los.',
          conflicts: await Promise.all(result.conflicts.map(eventSummary)),
        },
        { status: 409 },
      )
    }
    return apiError(result.error, result.status ?? 400, result.field)
  }

  const ev = await getEvent(result.id)
  return NextResponse.json(await eventDetail(ev!, user), { status: 201 })
}
