import { NextResponse } from 'next/server'
import { maybeRefreshSeries } from '@/lib/series'
import { myEvents } from '@/lib/events'
import { eventSummary, requireApiUser } from '@/lib/api-v1'
import { chatOf, unreadCount } from '@/lib/chat'

/** Eigene Termine: angelegt, zugesagt oder auf der Warteliste. */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  maybeRefreshSeries()
  const list = await myEvents(user.id)
  // Eine Serie hat einen Chat. Neue Nachrichten zaehlen nur beim ersten
  // Termin der Serie in der Liste, sonst doppelt.
  const seenChats = new Set<string>()
  const firstOfChat = list.map((e) => {
    const key = e.series_id ?? e.id
    if (seenChats.has(key)) return false
    seenChats.add(key)
    return true
  })
  const events = await Promise.all(
    list.map(async (e, i) => ({
      ...(await eventSummary(e)),
      place: { id: e.place_id, name: e.place_name },
      my_status: e.my_status === 'out' ? null : e.my_status,
      is_mine: e.creator_id === user.id,
      // Neue Nachrichten im Gruppenchat (E21), bei Serien der ganzen Serie
      chat_unread: firstOfChat[i] ? await unreadCount(user.id, chatOf(e)) : 0,
    })),
  )
  return NextResponse.json({ events })
}
