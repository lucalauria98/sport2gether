import { NextResponse } from 'next/server'
import { getEvent, leaveEvent } from '@/lib/events'
import { EVENT_GONE, apiError, eventDetail, findEvent, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Absagen. Danach rueckt automatisch jemand von der Warteliste nach (E12). */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  if (!(await findEvent(id))) return apiError(EVENT_GONE, 404)

  await leaveEvent(id, user.id)
  return NextResponse.json(await eventDetail((await getEvent(id))!, user))
}
