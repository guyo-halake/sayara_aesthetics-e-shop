// Sends the shop's waiting customer messages (WhatsApp through WAHA, email through SMTP).
// Supabase's scheduler (pg_cron) calls it every minute, so nothing runs on anyone's laptop.
// The wording comes from the templates edited in the admin page; the database writes each
// message into message_outbox and this function delivers it.
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6'

const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const secret = Deno.env.get('SEND_MESSAGES_SECRET') ?? ''
const wahaUrl = (Deno.env.get('WAHA_URL') ?? '').replace(/\/$/, '')
const wahaKey = Deno.env.get('WAHA_API_KEY') ?? ''
const wahaSession = Deno.env.get('WAHA_SESSION') || 'default'
const smtpUser = Deno.env.get('SMTP_USERNAME') ?? ''
const smtpPassword = (Deno.env.get('SMTP_PASSWORD') ?? '').replace(/\s/g, '')
const smtpHost = Deno.env.get('SMTP_HOST') || 'smtp.gmail.com'
const smtpPort = Number(Deno.env.get('SMTP_PORT') || 465)
const fromName = Deno.env.get('SMTP_SENDER_NAME') || 'Sayara Aesthetics'

const mailer = smtpUser && smtpPassword
  ? nodemailer.createTransport({ host: smtpHost, port: smtpPort, secure: smtpPort === 465, auth: { user: smtpUser, pass: smtpPassword } })
  : null

type Message = { id: string; channel: 'whatsapp' | 'email'; recipient: string; subject: string; body: string }

const sendWhatsapp = async (message: Message) => {
  if (!wahaUrl) throw new Error('WhatsApp sender is not set up (WAHA_URL)')
  try {
    const response = await fetch(`${wahaUrl}/api/sendText`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(wahaKey ? { 'x-api-key': wahaKey } : {}) },
      body: JSON.stringify({ session: wahaSession, chatId: `${message.recipient}@c.us`, text: message.body }),
      signal: AbortSignal.timeout(45000),
    })
    if (!response.ok) throw new Error(`WhatsApp ${response.status}: ${(await response.text()).slice(0, 300)}`)
  } catch (caught) {
    // The first message to a new chat can take a while (WhatsApp sets up encryption first).
    // The gateway still delivers it, so sending it again would send it twice.
    if (caught instanceof DOMException && caught.name === 'TimeoutError') return
    throw caught
  }
}

const sendEmail = async (message: Message) => {
  if (!mailer) throw new Error('Email is not set up (SMTP_USERNAME / SMTP_PASSWORD)')
  await mailer.sendMail({ from: `${fromName} <${smtpUser}>`, to: message.recipient, subject: message.subject, text: message.body })
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!secret || request.headers.get('x-sender-secret') !== secret) return new Response('Not allowed', { status: 401 })

  const { data, error } = await service.rpc('claim_customer_messages', { p_limit: 5 })
  if (error) {
    console.error('Could not collect messages', error)
    return Response.json({ error: 'CLAIM_FAILED' }, { status: 500 })
  }
  let sent = 0
  let failed = 0
  for (const message of (data ?? []) as Message[]) {
    let problem: string | null = null
    try {
      if (message.channel === 'whatsapp') await sendWhatsapp(message)
      else await sendEmail(message)
    } catch (caught) {
      problem = caught instanceof Error ? caught.message : String(caught)
    }
    const { error: finishError } = await service.rpc('finish_customer_message', {
      p_id: message.id, p_sent: problem === null, p_error: problem,
    })
    if (finishError) console.error('Could not record the result', message.id, finishError)
    if (problem) {
      failed += 1
      console.error('Not sent', message.channel, problem)
    } else sent += 1
  }
  return Response.json({ sent, failed })
})
