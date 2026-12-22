import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabaseConfigurationError =
  !supabaseUrl || !supabasePublishableKey
    ? 'Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to load the product catalog.'
    : ''

// On this laptop (npm run dev) the edge functions run in Docker, reached through the dev
// server at /local-functions. Production builds never set this and use Supabase's own.
const localFunctions = import.meta.env.DEV ? import.meta.env.VITE_LOCAL_FUNCTIONS : ''
const functionsFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const prefix = `${supabaseUrl}/functions/v1/`
  return url.startsWith(prefix)
    ? fetch(`${window.location.origin}/local-functions/${url.slice(prefix.length)}`, init)
    : fetch(input, init)
}

export const supabase = supabaseConfigurationError
  ? null
  : createClient<Database>(supabaseUrl, supabasePublishableKey, localFunctions ? { global: { fetch: functionsFetch } } : {})

/** The live shop address. Email links (confirm account, reset password) always open here. */
export const siteUrl = (import.meta.env.VITE_SITE_URL || 'https://sayaraaesthetics.azurewebsites.net').replace(/\/$/, '')

/** A second client that never stores a session, so signing someone else up keeps the admin signed in. */
export const createDetachedClient = () =>
  supabaseConfigurationError
    ? null
    : createClient<Database>(supabaseUrl, supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sayara-detached' },
      })
