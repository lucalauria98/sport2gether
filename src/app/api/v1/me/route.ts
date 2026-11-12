import { NextResponse } from 'next/server'
import { exec } from '@/lib/db'
import { displayNameError } from '@/lib/auth'
import { deleteAccount } from '@/lib/account'
import { apiError, meJson, readJson, requireApiUser } from '@/lib/api-v1'

/** Das eigene Konto. */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  return NextResponse.json(meJson(user))
}

/** Nur der Anzeigename. Profil mit Sportarten gibt es in der App nicht. */
export async function PATCH(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  const body = await readJson(request)
  const name = String(body.display_name ?? '').trim()
  const error = displayNameError(name)
  if (error) return apiError(error, 400, 'display_name')

  await exec('update app_user set display_name = $2 where id = $1', [user.id, name])
  return NextResponse.json(meJson({ ...user, display_name: name }))
}

/**
 * Konto loeschen, dieselbe Logik wie auf der Webseite: kuenftige eigene
 * Termine werden abgesagt, alle Sitzungen sind danach ungueltig.
 */
export async function DELETE(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  try {
    await deleteAccount(user.id)
  } catch (err) {
    console.error('Konto loeschen fehlgeschlagen:', err)
    return apiError('Das Löschen hat nicht geklappt. Dein Konto besteht weiter. Bitte versuch es noch einmal.', 500)
  }
  return NextResponse.json({ ok: true })
}
