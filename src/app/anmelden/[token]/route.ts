import { redirect } from 'next/navigation'
import { redeemMagicLink } from '@/lib/auth'

/**
 * Loest den Magic Link ein und setzt die Sitzung.
 * Danach geht es zum Profil, weil neue Konten dort ihren Namen setzen.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params
  const user = await redeemMagicLink(token)

  if (!user) redirect('/anmelden?fehler=link')
  redirect('/profil?willkommen=1')
}
