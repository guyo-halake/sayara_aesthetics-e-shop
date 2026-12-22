import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TrackedOrder } from './orders'
import { normalizeKenyanPhone, requireClient } from './orders'
import { siteUrl, supabase } from './supabase'

export type CustomerProfile = {
  full_name: string
  username: string | null
  phone: string | null
  location: string
  created_at: string
  wishlist: string[]
  bag: Record<string, number>
  bag_variants: Record<string, string>
}

export type AccountData = { role: 'admin' | 'client'; profile: CustomerProfile | null }

export type AccountOrder = TrackedOrder & {
  phone: string
  payments: {
    id: string
    method: string
    status: 'pending' | 'received' | 'failed' | 'refunded' | 'voided'
    amount: number
    reference: string | null
    created_at: string
  }[]
}

export type ProfileDetails = { full_name: string; username: string; phone: string; location: string }

const errorCodes = [
  'INVALID_LOGIN', 'EMAIL_NOT_CONFIRMED', 'TOO_MANY_ATTEMPTS', 'USERNAME_TAKEN', 'INVALID_USERNAME',
  'INVALID_PHONE', 'INVALID_NAME', 'INVALID_EMAIL', 'EMAIL_EXISTS', 'WEAK_PASSWORD', 'SAME_PASSWORD',
  'PASSWORD_MISMATCH',
] as const
export type AccountErrorCode = (typeof errorCodes)[number] | 'OTHER'

const authCodes: Record<string, AccountErrorCode> = {
  invalid_credentials: 'INVALID_LOGIN',
  email_not_confirmed: 'EMAIL_NOT_CONFIRMED',
  over_request_rate_limit: 'TOO_MANY_ATTEMPTS',
  over_email_send_rate_limit: 'TOO_MANY_ATTEMPTS',
  user_already_exists: 'EMAIL_EXISTS',
  email_exists: 'EMAIL_EXISTS',
  email_address_invalid: 'INVALID_EMAIL',
  validation_failed: 'INVALID_EMAIL',
  weak_password: 'WEAK_PASSWORD',
  same_password: 'SAME_PASSWORD',
}

/** Turns any sign-in, sign-up or profile error into one of the messages in account.json. */
export const getAccountError = (error: unknown): AccountErrorCode => {
  const { code, message } = error as { code?: string; message?: string }
  const known = errorCodes.find((candidate) => message?.includes(candidate)) ?? authCodes[code ?? '']
  if (!known) console.error('Account request failed.', error)
  return known ?? 'OTHER'
}

/** Follows the signed-in session and loads that person's profile for this shop. */
export const useAccount = (storeId: string | null) => {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionReady, setSessionReady] = useState(!supabase)
  const [loaded, setLoaded] = useState<{ userId: string; data: AccountData } | null>(null)
  const [failed, setFailed] = useState(false)
  const latestRequest = useRef(0)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setSessionReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? ''
  const reload = useCallback(async () => {
    const request = ++latestRequest.current
    setFailed(false)
    if (!supabase || !storeId || !userId) return
    const { data, error } = await supabase.rpc('get_my_account', { p_store_id: storeId })
    if (request !== latestRequest.current) return
    if (error || !data) {
      console.error('Could not load the account.', error)
      setFailed(true)
      return
    }
    setLoaded({ userId, data })
  }, [storeId, userId])

  useEffect(() => {
    void reload()
  }, [reload])

  const data = loaded && loaded.userId === userId ? loaded.data : null
  return {
    sessionReady,
    signedIn: Boolean(userId),
    userId,
    email: session?.user.email ?? '',
    data,
    failed,
    reload,
  }
}

export type AccountState = ReturnType<typeof useAccount>

export const signInCustomer = async (storeSlug: string, identifier: string, password: string) => {
  const client = requireClient()
  const value = identifier.trim()
  if (value.includes('@')) {
    const { error } = await client.auth.signInWithPassword({ email: value, password })
    if (error) throw error
    return
  }
  const phone = normalizeKenyanPhone(value)
  if (!phone) throw new Error('INVALID_LOGIN')
  const { data, error } = await client.functions.invoke('customer-login', {
    body: { store_slug: storeSlug, phone, password },
  })
  if (error) {
    const response = (error as { context?: unknown }).context
    const body = response instanceof Response ? await response.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
  const { error: sessionError } = await client.auth.setSession(data)
  if (sessionError) throw sessionError
}

/** Both password boxes must say the same thing. */
export const checkPasswordsMatch = (password: string, again: string) => {
  if (password !== again) throw new Error('PASSWORD_MISMATCH')
}

/** Returns false when the person still has to open the link in their email. */
export const createCustomerAccount = async (
  storeId: string,
  storeSlug: string,
  details: ProfileDetails & { email: string; password: string },
) => {
  const client = requireClient()
  const username = details.username.trim().toLowerCase()
  const phone = normalizeKenyanPhone(details.phone)
  if (!details.full_name.trim()) throw new Error('INVALID_NAME')
  if (!/^[a-z0-9][a-z0-9_.]{2,23}$/.test(username)) throw new Error('INVALID_USERNAME')
  if (!phone) throw new Error('INVALID_PHONE')

  const { data: available, error: usernameError } = await client.rpc('is_username_available', {
    p_store_id: storeId,
    p_username: username,
  })
  if (usernameError) throw usernameError
  if (!available) throw new Error('USERNAME_TAKEN')

  const { data, error } = await client.auth.signUp({
    email: details.email.trim(),
    password: details.password,
    options: {
      emailRedirectTo: `${siteUrl}/profile`,
      data: {
        store_slug: storeSlug,
        full_name: details.full_name.trim(),
        username,
        phone,
        location: details.location.trim(),
      },
    },
  })
  if (error) throw error
  // Supabase answers this way, on purpose, when the email already has an account.
  if (!data.session && data.user?.identities?.length === 0) throw new Error('EMAIL_EXISTS')
  return Boolean(data.session)
}

export const requestPasswordReset = async (email: string) => {
  const { error } = await requireClient().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${siteUrl}/reset-password`,
  })
  if (error) throw error
}

export const changePassword = async (password: string) => {
  const { error } = await requireClient().auth.updateUser({ password })
  if (error) throw error
}

export const saveMyProfile = async (storeId: string, details: ProfileDetails) => {
  const { error } = await requireClient().rpc('save_my_profile', { p_store_id: storeId, p_details: details })
  if (error) throw error
}

export const saveMyLists = async (
  storeId: string,
  lists: { wishlist: string[]; bag: Record<string, number>; variants: Record<string, string> },
) => {
  const { error } = await requireClient().rpc('save_my_lists', {
    p_store_id: storeId,
    p_wishlist: lists.wishlist,
    p_bag: lists.bag,
    p_bag_variants: lists.variants,
  })
  if (error) throw error
}

export const fetchMyOrders = async (storeId: string) => {
  const { data, error } = await requireClient().rpc('get_my_orders', { p_store_id: storeId })
  if (error) throw error
  return data ?? []
}

export const claimOrder = async (storeId: string, orderNumber: string, phone: string) => {
  const { error } = await requireClient().rpc('claim_store_order', {
    p_store_id: storeId,
    p_order_number: orderNumber,
    p_phone: phone,
  })
  if (error) throw error
}

export const amountDue = (order: TrackedOrder) =>
  order.status === 'cancelled' ? 0 : Math.max(order.total_amount - order.amount_received, 0)
