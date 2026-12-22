import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT')!,
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

// Public endpoint called by the database. It can only alert once per existing order.
Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const { order_id: orderId } = await request.json().catch(() => ({}))
  if (typeof orderId !== 'string') return new Response('Missing order_id', { status: 400 })

  const { data: order, error } = await supabase
    .from('orders')
    .update({ admin_notified_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('status', 'pending_confirmation')
    .not('checkout_token', 'is', null)
    .is('admin_notified_at', null)
    .select('store_id, order_number, total_amount, currency_code, payment_method, delivery_town')
    .maybeSingle()
  if (error) {
    console.error('Could not claim order', error)
    return new Response('Error', { status: 500 })
  }
  if (!order) return new Response('Nothing to send')

  const [{ data: members }, { data: subscriptions }] = await Promise.all([
    supabase.from('store_members').select('user_id').eq('store_id', order.store_id).eq('status', 'active'),
    supabase.from('push_subscriptions').select('*').eq('store_id', order.store_id),
  ])
  const activeUsers = new Set((members ?? []).map((member) => member.user_id))
  const payment = order.payment_method === 'mpesa' ? 'M-Pesa' : 'Pay on delivery'
  const payload = JSON.stringify({
    title: `New order ${order.order_number}`,
    body: `${order.currency_code} ${Number(order.total_amount).toLocaleString('en-KE')} · ${payment} · ${order.delivery_town}`,
    tag: order.order_number,
  })

  await Promise.all((subscriptions ?? [])
    .filter((subscription) => activeUsers.has(subscription.user_id))
    .map(async ({ endpoint, p256dh, auth }) => {
      try {
        await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, payload, { TTL: 86400, urgency: 'high' })
      } catch (pushError) {
        const status = (pushError as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
        } else {
          console.error('Push failed', status, pushError)
        }
      }
    }))
  return new Response('Sent')
})
