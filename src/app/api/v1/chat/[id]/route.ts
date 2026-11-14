import { NextResponse } from 'next/server'
import { deleteMessage } from '@/lib/chat'
import { UUID_RE, apiError, requireApiUser } from '@/lib/api-v1'

type Ctx = { params: Promise<{ id: string }> }

/** Nachricht loeschen: eigene, als Ersteller des Termins jede, als Admin jede. */
export async function DELETE(request: Request, { params }: Ctx) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  if (!UUID_RE.test(id)) return apiError('Diese Nachricht gibt es nicht mehr.', 404)

  const result = await deleteMessage(id, user)
  if (!result.ok) return apiError(result.error, result.status)
  return NextResponse.json({ ok: true })
}
