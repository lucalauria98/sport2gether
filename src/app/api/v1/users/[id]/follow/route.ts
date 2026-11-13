import { NextResponse } from 'next/server'
import { UUID_RE, apiError, requireApiUser } from '@/lib/api-v1'
import { followUser, unfollowUser } from '@/lib/follows'
import { PERSON_GONE, findPerson, personJson } from '@/lib/people'

type Ctx = { params: Promise<{ id: string }> }

async function change(request: Request, { params }: Ctx, follow: boolean) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  const { id } = await params
  if (!UUID_RE.test(id) || !(await findPerson(id))) return apiError(PERSON_GONE, 404)
  if (id === user.id) return apiError('Dir selbst kannst du nicht folgen.', 400)

  if (follow) await followUser(user.id, id)
  else await unfollowUser(user.id, id)
  return NextResponse.json(await personJson(id, user))
}

/** Folgen, ohne Anfrage (E6). Antwort: die Person wie bei GET. */
export async function POST(request: Request, ctx: Ctx) {
  return change(request, ctx, true)
}

/** Nicht mehr folgen. */
export async function DELETE(request: Request, ctx: Ctx) {
  return change(request, ctx, false)
}
