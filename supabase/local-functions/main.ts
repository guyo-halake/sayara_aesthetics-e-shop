// Runs the shop's edge functions on this computer (in Docker), against the real Supabase
// project and real Paystack, so payments and phone login work without deploying them.
// Started by supabase/local-functions/start.sh.
type Handler = (request: Request) => Response | Promise<Response>
const handlers: Record<string, Handler> = {}
const realServe = Deno.serve
let loading = ''
// Each function calls Deno.serve when it loads: keep its handler instead of opening a port.
;(Deno as { serve: unknown }).serve = (a: unknown, b?: unknown) => {
  handlers[loading] = (typeof a === 'function' ? a : b) as Handler
  return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} }
}
for (const name of ['paystack', 'customer-login', 'notify-order']) {
  loading = name
  await import(`../functions/${name}/index.ts`)
}
;(Deno as { serve: unknown }).serve = realServe

realServe({ hostname: '0.0.0.0', port: 8000 }, (request) => {
  const name = new URL(request.url).pathname.replace(/^\/(functions\/v1\/)?/, '').split('/')[0]
  const handler = handlers[name]
  return handler ? handler(request) : new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 })
})
console.log('Sayara functions ready:', Object.keys(handlers).join(', '))
