import { createClient } from 'npm:@supabase/supabase-js@2'

const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const secretKey = Deno.env.get('PAYSTACK_SECRET_KEY') ?? ''
// Money for this shop settles to its own number, not to the main Paystack account.
const subaccount = Deno.env.get('PAYSTACK_SUBACCOUNT') ?? ''
const siteUrl = Deno.env.get('SITE_URL') ?? ''

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'content-type': 'application/json',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

const paystack = async (path: string, body?: unknown) => {
  const response = await fetch(`https://api.paystack.co${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await response.json()
  return { ok: response.ok && result.status === true, message: String(result.message ?? ''), data: result.data ?? {} }
}

const finish = async (reference: string, paid: boolean, data: Record<string, unknown> = {}) => {
  const { data: status, error } = await service.rpc('finish_online_payment', {
    p_reference: reference,
    p_paid: paid,
    p_amount: Number(data.amount ?? 0) / 100,
    p_currency: data.currency ?? '',
    p_channel: data.channel ?? '',
  })
  if (error) throw error
  return status as string
}

/** Asks Paystack what happened. A payment only counts when Paystack says so. */
const check = async (reference: string, startedAt: string) => {
  const age = Date.now() - new Date(startedAt).getTime()
  const { ok, data } = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`)
  if (ok && data.status === 'success') return { status: await finish(reference, true, data) }
  const failed = ok && ['failed', 'reversed'].includes(data.status)
  // A card page can be reopened, so "abandoned" only ends the payment after a day.
  if (failed || age > 24 * 60 * 60_000) return { status: await finish(reference, false) }
  return { status: 'waiting' }
}

const isFromPaystack = async (raw: string, signature: string) => {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secretKey), { name: 'HMAC', hash: 'SHA-512' }, false, ['verify'],
  )
  const bytes = new Uint8Array((signature.match(/../g) ?? []).map((pair) => parseInt(pair, 16)))
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(raw))
}

const start = async (request: Request, body: Record<string, unknown>) => {
  const method = body.method === 'card' ? 'card' : 'mpesa'
  const digits = String(body.pay_phone ?? '').replace(/\D/g, '').replace(/^254/, '').replace(/^0/, '')
  if (method === 'mpesa' && !/^[17]\d{8}$/.test(digits)) return reply(400, { error: 'INVALID_PHONE' })

  const { data: payment, error } = await service.rpc('start_online_payment', {
    p_store_id: body.store_id,
    p_order_number: body.order_number,
    p_phone: body.phone,
    p_method: method,
  })
  if (error) {
    const code = ['ORDER_NOT_FOUND', 'ALREADY_PAID', 'TOO_MANY_PAYMENTS'].find((item) => error.message.includes(item))
    if (!code) console.error('Could not start the payment', error)
    return reply(code ? 400 : 500, { error: code ?? 'FAILED' })
  }

  // Paying twice is the worst mistake here: look at earlier tries before asking for money again.
  for (const earlier of payment.earlier) {
    if ((await check(earlier.reference, earlier.created_at)).status === 'paid') {
      await finish(payment.reference, false)
      return reply(400, { error: 'ALREADY_PAID' })
    }
  }

  const shared = {
    email: payment.email,
    amount: String(Math.round(Number(payment.amount) * 100)),
    currency: payment.currency,
    reference: payment.reference,
    metadata: { order_number: payment.order_number },
    ...(subaccount ? { subaccount, bearer: 'subaccount' } : {}),
  }
  const result = method === 'mpesa'
    ? await paystack('/charge', { ...shared, mobile_money: { phone: `+254${digits}`, provider: 'mpesa' } })
    : await paystack('/transaction/initialize', {
      ...shared,
      channels: ['card'],
      callback_url: `${siteUrl || request.headers.get('origin')}/order-received`,
    })
  const url = result.data.authorization_url
  if (!result.ok || result.data.status === 'failed' || (method === 'card' && !url)) {
    console.error('Paystack refused the payment', method, result.message, result.data.message ?? '')
    await finish(payment.reference, false)
    return reply(502, { error: 'PAYSTACK_REFUSED' })
  }
  return reply(200, { reference: payment.reference, url: method === 'card' ? url : null })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' })
  if (!secretKey) return reply(503, { error: 'NOT_CONFIGURED' })

  const raw = await request.text()
  let body: Record<string, any>
  try {
    body = JSON.parse(raw)
  } catch {
    return reply(400, { error: 'INVALID_REQUEST' })
  }

  try {
    const signature = request.headers.get('x-paystack-signature')
    if (signature) {
      if (!await isFromPaystack(raw, signature)) return reply(401, { error: 'INVALID_SIGNATURE' })
      if (body.event === 'charge.success') await finish(String(body.data?.reference ?? ''), true, body.data)
      return reply(200, { received: true })
    }
    if (body.action === 'start') return await start(request, body)
    if (body.action === 'check' || body.action === 'sweep') {
      const query = service.from('online_payments').select('reference, status, created_at')
      const { data: rows, error } = body.action === 'check'
        ? await query.eq('reference', String(body.reference ?? ''))
        : await query.eq('status', 'started').order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      if (body.action === 'check') {
        const row = rows[0]
        if (!row) return reply(404, { error: 'NOT_FOUND' })
        return reply(200, row.status === 'paid' ? { status: 'paid' } : await check(row.reference, row.created_at))
      }
      for (const row of rows) {
        await check(row.reference, row.created_at).catch((checkError) => console.error('Check failed', row.reference, checkError))
      }
      return reply(200, { checked: rows.length })
    }
    return reply(400, { error: 'INVALID_REQUEST' })
  } catch (error) {
    console.error('Payment request failed', error)
    return reply(500, { error: 'FAILED' })
  }
})
