import { NextResponse } from 'next/server'
import { chatCount, chatMessages, chatOf, isChatMember, markRead, postMessage, canDeleteMessage, type ChatMessage } from '@/lib/chat'
import { EVENT_GONE, apiError, apiUser, findEvent, isoDate, readJson, requireApiUser } from '@/lib/api-v1'
import type { User } from '@/lib/auth'
import type { EventWithPlace } from '@/lib/events'

type Ctx = { params: Promise<{ id: string }> }

async function messageJson(ev: EventWithPlace, m: ChatMessage, viewer: User) {
  return {
    id: m.id,
    author: m.user_id ? { id: m.user_id, name: m.display_name } : null,
    body: m.body,
    created_at: isoDate(m.created_at),
    mine: m.user_id === viewer.id,
    can_delete: await canDeleteMessage(ev, m, viewer),
  }
}

/**
 * Gruppenchat des Termins (E11, E21). Nur wer dazugehoert, sieht die
 * Nachrichten, alle anderen nur die Zahl. Lesen setzt "gelesen".
 */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)
  const user = await apiUser(request)
  const chat = chatOf(ev)

  if (!user || !(await isChatMember(ev, user.id))) {
    return NextResponse.json({ member: false, series: chat.kind === 'series', count: await chatCount(chat), messages: [] })
  }
  const messages = await chatMessages(chat)
  await markRead(user.id, chat)
  return NextResponse.json({
    member: true,
    series: chat.kind === 'series',
    count: messages.length,
    messages: await Promise.all(messages.map((m) => messageJson(ev, m, user))),
  })
}

/** Nachricht schreiben. Antwort: die neue Nachricht. */
export async function POST(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  const ev = await findEvent(id)
  if (!ev) return apiError(EVENT_GONE, 404)

  const body = await readJson(request)
  const result = await postMessage(ev, user, body.body)
  if (!result.ok) return apiError(result.error, result.status, 'body')
  return NextResponse.json(await messageJson(ev, result.message, user), { status: 201 })
}
