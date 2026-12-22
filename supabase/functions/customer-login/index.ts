import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'content-type': 'application/json',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

// Signs a customer in with a phone number. The answer never says whether the phone has an account.
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' })

  const { store_slug: storeSlug, phone, password } = await request.json().catch(() => ({}))
  if (typeof storeSlug !== 'string' || typeof phone !== 'string' || typeof password !== 'string' || !password) {
    return reply(400, { error: 'INVALID_LOGIN' })
  }

  const { data: emails, error } = await service.rpc('customer_login_emails', {
    p_store_slug: storeSlug,
    p_phone: phone,
  })
  if (error) {
    const tooMany = error.message.includes('TOO_MANY_ATTEMPTS')
    if (!tooMany) console.error('Could not look up the phone number', error)
    return reply(tooMany ? 429 : 500, { error: tooMany ? 'TOO_MANY_ATTEMPTS' : 'FAILED' })
  }

  for (const email of emails as string[]) {
    const client = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error: signInError } = await client.auth.signInWithPassword({ email, password })
    if (data.session) {
      return reply(200, {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      })
    }
    // Only sent after the right password, so it does not reveal who has an account.
    if (signInError?.code === 'email_not_confirmed') return reply(403, { error: 'EMAIL_NOT_CONFIRMED' })
  }
  return reply(401, { error: 'INVALID_LOGIN' })
})
