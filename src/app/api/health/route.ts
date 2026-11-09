import { NextResponse } from 'next/server'
import { query } from '@/lib/db'

// Immer frisch pruefen, nie zwischenspeichern.
export const dynamic = 'force-dynamic'

/**
 * Gesundheitspruefung fuer Ueberwachungsdienste: 200, wenn eine einfache
 * Datenbankabfrage klappt, sonst 503. Die Antwort enthaelt bewusst keine
 * internen Details, auch keine Fehlermeldung.
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    await query('select 1')
    return NextResponse.json({ status: 'ok' }, { headers })
  } catch {
    return NextResponse.json({ status: 'error' }, { status: 503, headers })
  }
}
