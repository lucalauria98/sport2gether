import { NextResponse } from 'next/server'
import { UUID_RE, apiError, apiUser } from '@/lib/api-v1'
import { PERSON_GONE, personJson } from '@/lib/people'

type Ctx = { params: Promise<{ id: string }> }

/** Eine Person: Name, wie man zueinander steht, was sie demnaechst vorhat. */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params
  const json = UUID_RE.test(id) ? await personJson(id, await apiUser(request)) : null
  if (!json) return apiError(PERSON_GONE, 404)
  return NextResponse.json(json)
}
