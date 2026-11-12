import { NextResponse } from 'next/server'
import { getEvent, upcomingEvents } from '@/lib/events'
import { createEvent } from '@/lib/event-write'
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
  // Termine nur mit Link gibt es in der App nicht (KONZEPT.md 1.1).
  const raw = { ...body, visibility: 'public' }
  // Wiederholung (E13): weekly, biweekly oder nichts
  const repeat = body.repeat ?? null
  if (repeat !== null && repeat !== 'weekly' && repeat !== 'biweekly') {
    return apiError('Ungültige Wiederholung.', 400, 'repeat')
  }
  const repeatWeeks = repeat === 'weekly' ? 1 : repeat === 'biweekly' ? 2 : 0
  const result = await createEvent(user, String(body.place_id ?? ''), raw, body.force === true, repeatWeeks)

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
