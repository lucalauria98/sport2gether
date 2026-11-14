import { NextResponse } from 'next/server'
import { exec } from '@/lib/db'
import { displayNameError } from '@/lib/auth'
import { deleteAccount } from '@/lib/account'
import { apiError, meJson, readJson, requireApiUser } from '@/lib/api-v1'
import { GENDERS, parseBirthYear } from '@/lib/audience'

/** Das eigene Konto. */
export async function GET(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user
  return NextResponse.json(meJson(user))
}

/**
 * Anzeigename, und freiwillig Geschlecht und Geburtsjahr fuer Termine mit
 * Zielgruppe (E24). Nur was im Rumpf steht, wird geaendert; null leert.
 */
export async function PATCH(request: Request) {
  const user = await requireApiUser(request)
  if (user instanceof NextResponse) return user

  const body = await readJson(request)
  let next = { ...user }

  if ('display_name' in body) {
    const name = String(body.display_name ?? '').trim()
    const error = displayNameError(name)
    if (error) return apiError(error, 400, 'display_name')
    next = { ...next, display_name: name }
  }
  if ('gender' in body) {
    const gender = body.gender === null || body.gender === '' ? null : String(body.gender)
    if (gender !== null && !(GENDERS as readonly string[]).includes(gender)) {
      return apiError('Ungültige Angabe.', 400, 'gender')
    }
    next = { ...next, gender }
  }
  if ('birth_year' in body) {
    const year = parseBirthYear(body.birth_year)
    if (!year.ok) return apiError(year.error, 400, 'birth_year')
    next = { ...next, birth_year: year.value }
  }

  await exec('update app_user set display_name = $2, gender = $3, birth_year = $4 where id = $1', [
    user.id,
    next.display_name,
    next.gender ?? null,
    next.birth_year ?? null,
  ])
  return NextResponse.json(meJson(next))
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
