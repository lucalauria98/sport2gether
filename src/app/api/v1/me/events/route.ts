import { NextResponse } from 'next/server'
import { maybeRefreshSeries } from '@/lib/series'
import { myEvents } from '@/lib/events'
import { eventSummary, requireApiUser } from '@/lib/api-v1'

/** Eigene Termine: angelegt, zugesagt oder auf der Warteliste. */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  maybeRefreshSeries()
  const list = await myEvents(user.id)
  const events = await Promise.all(
    list.map(async (e) => ({
      ...(await eventSummary(e)),
      place: { id: e.place_id, name: e.place_name },
      my_status: e.my_status === 'out' ? null : e.my_status,
      is_mine: e.creator_id === user.id,
    })),
  )
  return NextResponse.json({ events })
}
