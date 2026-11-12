import { NextResponse } from 'next/server'
import { bearerToken, deleteSession } from '@/lib/auth'

/** Abmelden: der Token gilt danach nicht mehr. */
export async function POST(request: Request) {
  const t = bearerToken(request.headers.get('authorization'))
  if (t) await deleteSession(t)
  return NextResponse.json({ ok: true })
}
