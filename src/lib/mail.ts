import { exec, queryOne } from './db'
import { APP_NAME } from './brand'

/**
 * E-Mail-Versand.
 *
 * Bewusst ueber SMTP und nicht ueber die Schnittstelle eines einzelnen
 * Anbieters. SMTP sprechen Brevo, Mailjet, Scaleway, Postmark und jeder
 * eigene Server. Ein Anbieterwechsel ist damit eine Zeile in der .env und
 * kein Codeumbau, genau wie bei der Datenbank (KONZEPT.md Abschnitt 7).
 *
 * Ohne SMTP_URL wird nichts versendet, sondern nur in die Tabelle outbox
 * geschrieben und auf der Konsole ausgegeben. So laeuft die Entwicklung
 * ohne Konto bei irgendwem.
 *
 * Jede Nachricht landet IMMER zuerst in outbox. Der Versand ist der zweite
 * Schritt und darf scheitern, ohne den Vorgang abzubrechen: eine Zusage soll
 * nicht daran scheitern, dass der Mailserver gerade klemmt.
 */

export type MailStatus = 'sent' | 'logged' | 'failed'

const FROM = process.env.MAIL_FROM ?? `${APP_NAME} <noreply@localhost>`
const SMTP_URL = process.env.SMTP_URL?.trim()

/** Wird beim ersten Versand aufgebaut und danach wiederverwendet. */
const globalForMail = globalThis as unknown as {
  __s2gMailer?: Promise<import('nodemailer').Transporter | null>
}

async function transporter(): Promise<import('nodemailer').Transporter | null> {
  if (!SMTP_URL) return null
  if (!globalForMail.__s2gMailer) {
    globalForMail.__s2gMailer = (async () => {
      const nodemailer = await import('nodemailer')
      return nodemailer.createTransport(SMTP_URL)
    })()
  }
  return globalForMail.__s2gMailer
}

export async function send(
  to: string,
  subject: string,
  body: string,
  actorId: string | null = null,
): Promise<MailStatus> {
  // Genau diese Zeile wird spaeter als versendet markiert. Ueber Adresse und
  // Betreff zu gehen waere falsch: zwei gleiche Betreffs an dieselbe Person
  // kommen vor, etwa zwei Absagen.
  const row = await queryOne<{ id: string }>(
    'insert into outbox (to_email, subject, body, actor_id) values ($1, $2, $3, $4) returning id',
    [to, subject, body, actorId],
  )

  const tx = await transporter()

  if (!tx) {
    if (process.env.NODE_ENV !== 'production') {
      console.log('\n--- E-Mail (kein SMTP_URL gesetzt, nur protokolliert) ---')
      console.log(`An:      ${to}`)
      console.log(`Betreff: ${subject}`)
      console.log(body)
      console.log('---------------------------------------------------------\n')
    }
    return 'logged'
  }

  try {
    const info = await tx.sendMail({ from: FROM, to, subject, text: body })
    if (row) await exec('update outbox set sent_at = now() where id = $1', [row.id])
    if (process.env.NODE_ENV !== 'production') {
      console.log(`E-Mail an ${to} versendet (${info.messageId})`)
    }
    return 'sent'
  } catch (err) {
    // Nicht werfen. Die Nachricht steht in outbox und ist nicht verloren.
    console.error(`E-Mail an ${to} fehlgeschlagen: ${(err as Error).message}`)
    return 'failed'
  }
}

/** Ist ein Versanddienst eingerichtet? Fuer Hinweise in der Oberflaeche. */
export function mailConfigured(): boolean {
  return Boolean(SMTP_URL)
}
