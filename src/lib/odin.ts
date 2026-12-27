import { FunctionsHttpError } from '@supabase/supabase-js'
import { chicImage } from './chic'
import { siteUrl, supabase } from './supabase'

export type OdinDraft = { name: string; description: string; category: string }

const messages: Record<string, string> = {
  NO_PHOTO: 'Add a product photo first, then ask Odin.',
  AI_BUSY: 'Odin is busy right now. Try again in a minute.',
  AI_NOT_CONFIGURED: 'Odin AI is not set up yet (no AI key on the server).',
  NOT_ALLOWED: 'Only shop admins can use Odin AI. Sign in again and retry.',
}

/** Shrinks a photo so it uploads in a moment on a phone connection. */
const shrinkPhoto = async (file: File) => {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot read the photo.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1] }
}

/** A photo already in the shop, as a full https link Odin can fetch. */
const shopPhotoLink = (imageUrl: string) => {
  if (!imageUrl) return ''
  const url = chicImage(imageUrl)
  return url.startsWith('/') ? `${siteUrl}${url}` : url
}

/** Asks Odin AI for a product name, description and category from its photos. */
export async function askOdin(options: {
  storeId: string
  files: File[]
  imageUrl?: string | null
  name?: string
  categories: string[]
}): Promise<OdinDraft> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const images = await Promise.all(options.files.filter((file) => file.type.startsWith('image/')).slice(0, 3).map(shrinkPhoto))
  const imageLinks = images.length ? [] : [shopPhotoLink(options.imageUrl ?? '')].filter(Boolean)
  if (!images.length && !imageLinks.length) throw new Error(messages.NO_PHOTO)

  const { data, error } = await supabase.functions.invoke('odin-ai', {
    body: {
      store_id: options.storeId,
      images,
      image_urls: imageLinks,
      name: options.name ?? '',
      categories: options.categories,
    },
  })
  if (error) {
    let code = ''
    if (error instanceof FunctionsHttpError) {
      code = String((await error.context.json().catch(() => ({})))?.error ?? '')
    }
    throw new Error(messages[code] ?? 'Odin could not write this one. Try again, or write it yourself.')
  }
  return data as OdinDraft
}
