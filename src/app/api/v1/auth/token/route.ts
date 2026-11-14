import { NextResponse } from 'next/server'
import { redeemLoginCode } from '@/lib/auth'
import { apiError, meJson, readJson } from '@/lib/api-v1'

/** Tauscht E-Mail und Code gegen einen Token (90 Tage gueltig). */
export async function POST(request: Request) {
  const body = await readJson(request)
  const result = await redeemLoginCode(String(body.email ?? ''), String(body.code ?? ''))
  if (!result.ok) return apiError(result.error, 400, 'code')

  return NextResponse.json({
    token: result.token,
    user: meJson(result.user),
    // Neue Konten heissen vorlaeufig wie der Teil vor dem @. Die App fragt
    // dann nach einem Namen, damit andere nicht die Adresse sehen.
    needs_name: result.created,
  })
}
