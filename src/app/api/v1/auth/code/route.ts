import { NextResponse } from 'next/server'
import { z } from 'zod'
import { clientIp, requestLogin } from '@/lib/auth'
import { mailConfigured } from '@/lib/mail'
import { apiError, readJson } from '@/lib/api-v1'

/**
 * Schickt eine Mail mit sechsstelligem Code (und dem Link fuer die Webseite).
 * Gleiche Antwort fuer alle Adressen, sie verraet nichts ueber Konten.
 */
export async function POST(request: Request) {
  const body = await readJson(request)
  const email = String(body.email ?? '').trim()
  if (!z.email().safeParse(email).success) {
    return apiError('Das sieht nicht nach einer E-Mail-Adresse aus.', 400, 'email')
  }

  // Ohne Versanddienst kaeme in Produktion niemand an seinen Code. Dann
  // ehrlich scheitern, statt den Code irgendwo anzuzeigen.
  const devMode = !mailConfigured()
  if (devMode && process.env.NODE_ENV === 'production') {
    return apiError(
      'Der E-Mail-Versand ist noch nicht eingerichtet, deshalb kann gerade niemand ' +
        'angemeldet werden. Bitte melde dich beim Betreiber.',
      503,
    )
  }

  const sent = await requestLogin(email, clientIp(request.headers.get('x-forwarded-for')))
  if (!sent) {
    return apiError('Bitte warte ein paar Minuten, bevor du einen neuen Code anforderst.', 429)
  }

  // Nur in der Entwicklung ohne Versanddienst: der Code steht in der Antwort,
  // wie der Link auf /anmelden.
  return NextResponse.json(devMode ? { ok: true, dev_code: sent.code } : { ok: true })
}
