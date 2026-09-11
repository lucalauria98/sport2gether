import { NextResponse } from 'next/server'
import { query } from '@/lib/db'

/**
 * Welche Gebiete importiert sind. Die Karte sagt damit, wenn man in einem
 * Bereich ist, fuer den noch nichts geladen wurde.
 */
export async function GET() {
  const areas = await query<{
    name: string
    south: number
    west: number
    north: number
    east: number
    place_count: number
  }>('select name, south, west, north, east, place_count from import_area order by name')

  return NextResponse.json({ areas }, { headers: { 'Cache-Control': 'public, max-age=300' } })
}
