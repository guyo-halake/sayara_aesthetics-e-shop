import { createClient } from 'npm:@supabase/supabase-js@2'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'

// Odin AI: writes a product name, description and category from product photos.
// Only signed-in admins of the store can use it.
//
// Swap the AI by changing three function secrets, no code change:
//   AI_PROVIDER  gemini | openai | anthropic   (default gemini)
//   AI_API_KEY   the provider's key
//   AI_MODEL     optional; each provider has a sensible default below
//   AI_FALLBACK_MODEL  optional; tried once if the main model is busy or slow

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'content-type': 'application/json',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

type Image = { mime: string; data: string }
type Draft = { name: string; description: string; category: string }

const provider = (Deno.env.get('AI_PROVIDER') || 'gemini').toLowerCase()
const apiKey = Deno.env.get('AI_API_KEY') || ''
const defaultModels: Record<string, string> = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-haiku-5-5',
}
const fallbackModels: Record<string, string> = { gemini: 'gemini-3.1-flash-lite' }
const model = Deno.env.get('AI_MODEL') || defaultModels[provider] || ''
const fallbackModel = Deno.env.get('AI_FALLBACK_MODEL') ?? fallbackModels[provider] ?? ''

const instructions = (categories: string[], hints: Record<string, string>) => `You write product listings for Sayara Aesthetics, a Kenyan online shop selling beauty & charms, nurse & medic finds, tech & gadgets and gifts.
Look at the product photo(s) and reply with JSON only: {"name": "...", "description": "...", "category": "..."}.
- name: short and specific (max 60 characters). Include the brand only if it is clearly visible. No hype words.
- description: 2 to 3 warm, plain sentences: what it is, what it looks like, who or what it suits. Do not invent specs, sizes, ingredients, prices, ratings or claims you cannot see. British/Kenyan English.
- category: copy exactly one from this list: ${categories.join(', ') || 'General'}.
${hints.name ? `The admin's current name for it: "${hints.name}".` : ''}
${hints.notes ? `Notes from the admin: ${hints.notes}` : ''}`.trim()

const parseDraft = (text: string): Draft => {
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  const value = JSON.parse(json)
  return {
    name: String(value.name ?? '').trim().slice(0, 80),
    description: String(value.description ?? '').trim().slice(0, 1200),
    category: String(value.category ?? '').trim(),
  }
}

const askGemini = async (model: string, prompt: string, images: Image[]) => {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [...images.map((image) => ({ inline_data: { mime_type: image.mime, data: image.data } })), { text: prompt }] }],
      generationConfig: {
        temperature: 0.6,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, description: { type: 'STRING' }, category: { type: 'STRING' } },
          required: ['name', 'description', 'category'],
        },
      },
    }),
    signal: AbortSignal.timeout(35000),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body?.error?.message || `Gemini error ${response.status}`)
  return String(body?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? '').join('') ?? '')
}

const askOpenAI = async (model: string, prompt: string, images: Image[]) => {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.6,
      response_format: { type: 'json_object' },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          ...images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } })),
        ],
      }],
    }),
    signal: AbortSignal.timeout(35000),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body?.error?.message || `OpenAI error ${response.status}`)
  return String(body?.choices?.[0]?.message?.content ?? '')
}

const askAnthropic = async (model: string, prompt: string, images: Image[]) => {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 800,
      messages: [{
        role: 'user',
        content: [
          ...images.map((image) => ({ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } })),
          { type: 'text', text: prompt },
        ],
      }],
    }),
    signal: AbortSignal.timeout(35000),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body?.error?.message || `Anthropic error ${response.status}`)
  return String(body?.content?.map((part: { text?: string }) => part.text ?? '').join('') ?? '')
}

const ask = { gemini: askGemini, openai: askOpenAI, anthropic: askAnthropic }[provider]

// Photos already in the shop (editing a product) are fetched here, but only from this
// project's storage or the shop's own site, so the function cannot be used to fetch anything else.
const hostOf = (value: string | undefined) => {
  try { return value ? new URL(value.trim().replace(/^["']|["']$/g, '')).host : '' } catch { return '' }
}
const allowedImageHosts = [
  hostOf(Deno.env.get('SUPABASE_URL')),
  hostOf(Deno.env.get('SITE_URL')),
  'sayaraaesthetics.azurewebsites.net',
].filter(Boolean)
const fetchImage = async (url: string): Promise<Image | string> => {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || !allowedImageHosts.includes(parsed.host)) return 'not a shop photo'
  const response = await fetch(parsed, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) return `photo answered ${response.status}`
  const mime = (response.headers.get('content-type') || '').split(';')[0].trim()
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) return `not a photo (${mime})`
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > 4 * 1024 * 1024) return 'photo larger than 4 MB'
  return { mime, data: encodeBase64(bytes) }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers })
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' })
  if (!ask || !apiKey || !model) return reply(503, { error: 'AI_NOT_CONFIGURED' })

  const authorization = request.headers.get('authorization') || ''
  const body = await request.json().catch(() => null)
  const storeId = typeof body?.store_id === 'string' ? body.store_id : ''
  if (!storeId || !authorization.startsWith('Bearer ')) return reply(401, { error: 'NOT_ALLOWED' })

  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: isMember } = await client.rpc('is_store_member', { p_store_id: storeId })
  if (isMember !== true) return reply(403, { error: 'NOT_ALLOWED' })

  const images: Image[] = (Array.isArray(body.images) ? body.images : [])
    .filter((image: Image) => /^image\/(jpeg|png|webp)$/.test(image?.mime) && typeof image?.data === 'string' && image.data.length < 3_000_000)
    .slice(0, 3)
  const skipped: string[] = []
  for (const url of (Array.isArray(body.image_urls) ? body.image_urls : []).slice(0, 3 - images.length)) {
    const image = typeof url === 'string'
      ? await fetchImage(url).catch((error) => `photo could not be fetched: ${error instanceof Error ? error.message : error}`)
      : 'bad link'
    if (typeof image === 'string') skipped.push(image)
    else images.push(image)
  }
  if (!images.length) return reply(400, { error: 'NO_PHOTO', skipped })

  const categories = (Array.isArray(body.categories) ? body.categories : []).filter((c: unknown) => typeof c === 'string').slice(0, 60)
  const hints = {
    name: typeof body.name === 'string' ? body.name.slice(0, 120) : '',
    notes: typeof body.notes === 'string' ? body.notes.slice(0, 400) : '',
  }

  try {
    const prompt = instructions(categories, hints)
    let used = model
    let text: string
    try {
      text = await ask(model, prompt, images)
    } catch (error) {
      if (!fallbackModel || fallbackModel === model) throw error
      console.warn('Odin AI main model failed, trying the backup', model, error)
      used = fallbackModel
      text = await ask(fallbackModel, prompt, images)
    }
    const draft = parseDraft(text)
    if (!draft.name || !draft.description) throw new Error('The AI reply was empty')
    if (categories.length && !categories.includes(draft.category)) {
      draft.category = categories.find((c: string) => c.toLowerCase() === draft.category.toLowerCase()) ?? ''
    }
    return reply(200, { ...draft, provider, model: used })
  } catch (error) {
    console.error('Odin AI failed', provider, model, error)
    const message = error instanceof Error ? error.message : String(error)
    const busy = /quota|rate|exhausted|429|overloaded/i.test(message)
    return reply(busy ? 429 : 502, { error: busy ? 'AI_BUSY' : 'AI_FAILED', detail: message.replaceAll(apiKey, '***').slice(0, 300) })
  }
})
