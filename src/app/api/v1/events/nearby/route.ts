import { NextResponse } from 'next/server'
import { maybeRefreshSeries } from '@/lib/series'
import { query } from '@/lib/db'
import { eventsInAreas, parseAreas } from '@/lib/areas'
import { apiError, apiUser, eventSummary, readJson } from '@/lib/api-v1'

/**
 * "In deiner Naehe": kommende oeffentliche Termine in den Gegenden der App.
 * POST, weil die Gegenden im Rumpf stehen. Gespeichert wird dabei nichts.
 * Angemeldet steht der eigene Stand dabei.
 */
export async function POST(request: Request) {
  const body = await readJson(request)
  const parsed = parseAreas(body.areas)
  if (!parsed.ok) return apiError(parsed.error, 400, 'areas')

  maybeRefreshSeries()
  const list = await eventsInAreas(parsed.areas)
  const user = await apiUser(request)
  const mine = new Map<string, string>()
  if (user && list.length > 0) {
    const rows = await query<{ event_id: string; status: string }>(
      `select event_id, status from rsvp
        where user_id = $1 and status <> 'out' and event_id = any($2::uuid[])`,
      [user.id, list.map((e) => e.id)],
    )
    for (const r of rows) mine.set(r.event_id, r.status)
  }

  const events = await Promise.all(
    list.map(async (e) => ({
      ...(await eventSummary(e)),
      place: { id: e.place_id, name: e.place_name },
      distance_m: e.distance_m,
      my_status: mine.get(e.id) ?? null,
      is_mine: user ? e.creator_id === user.id : false,
    })),
  )
  return NextResponse.json({ events })
}
