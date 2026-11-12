import { NextResponse } from 'next/server'
import { upcomingEvents } from '@/lib/events'
import { eventSummary } from '@/lib/api-v1'

/**
 * Die naechsten oeffentlichen Termine, fuer den Tab "Termine" der App.
 * "Nur mit Link"-Termine und abgesagte Termine stehen hier nicht.
 */
export async function GET() {
  const list = await upcomingEvents(50)
  const events = await Promise.all(
    list.map(async (e) => ({
      ...(await eventSummary(e)),
      place: { id: e.place_id, name: e.place_name },
    })),
  )
  return NextResponse.json({ events })
}
