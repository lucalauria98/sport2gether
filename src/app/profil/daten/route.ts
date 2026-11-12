import { NextResponse } from 'next/server'
import { exportUserData } from '@/lib/account'
import { currentUser } from '@/lib/auth'

// Persoenliche Daten: nie zwischenspeichern.
export const dynamic = 'force-dynamic'

/** "Meine Daten herunterladen" (DSGVO Art. 15 und 20): JSON-Datei. */
export async function GET() {
  const user = await currentUser()
  if (!user) {
    return NextResponse.json({ error: 'Nicht angemeldet.' }, { status: 401 })
  }

  const data = await exportUserData(user.id)
  if (!data) return NextResponse.json({ error: 'Nicht gefunden.' }, { status: 404 })

  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="meine-daten-${day}.json"`,
      'Cache-Control': 'no-store',
    },
  })
}
