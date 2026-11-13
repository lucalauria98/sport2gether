import { NextResponse } from 'next/server'
import { requireApiUser } from '@/lib/api-v1'
import { followLists } from '@/lib/people'

/** Wem man folgt und wer einem folgt. Gegenseitig heisst "Freunde". */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  return NextResponse.json(await followLists(user.id))
}
