import type { Json } from './database.types'
import { supabase, supabaseConfigurationError } from './supabase'

export type TrackedOrder = {
  order_number: string
  status: 'pending_confirmation' | 'confirmed' | 'processing' | 'fulfilled' | 'cancelled'
  delivery_status: string
  /** 1 received, 2 confirmed, 3 packaging, 4 on the way, 5 arrived. */
  stage: number
  stage_times: Record<string, string>
  delivery_method: 'delivery' | 'pickup'
  pickup_provider: string | null
  delivery_town: string | null
  delivery_county: string | null
  payment_method: string
  currency_code: string
  subtotal_amount: number
  delivery_fee: number
  total_amount: number
  tracking_carrier: string | null
  tracking_number: string | null
  tracking_url: string | null
  created_at: string
  amount_received: number
  payment_submitted: boolean
  in_account: boolean
  items: {
    id: string
    product_id: string | null
    image: string | null
    rating: number | null
    name: string
    variant: string
    quantity: number
    line_total: number
  }[]
}

export type SavedOrder = { orderNumber: string; phone: string }

export const requireClient = () => {
  if (!supabase) throw new Error(supabaseConfigurationError)
  return supabase
}

/** Accepts 07.., 01.., 7.., 254.. and +254 formats. Returns 2547######## or ''. */
export const normalizeKenyanPhone = (value: string) => {
  const digits = value.replace(/\D/g, '').replace(/^254/, '').replace(/^0/, '')
  return /^[17]\d{8}$/.test(digits) ? `254${digits}` : ''
}

export const placeStoreOrder = async (order: {
  storeId: string
  checkoutToken: string
  items: { product_id: string; quantity: number; variant: string }[]
  details: { [key: string]: Json }
  expectedTotal: number
}) => {
  const { data, error } = await requireClient().rpc('place_store_order', {
    p_store_id: order.storeId,
    p_checkout_token: order.checkoutToken,
    p_items: order.items,
    p_details: order.details,
    p_expected_total: order.expectedTotal,
  })
  if (error) throw error
  return data
}

export const fetchStoreOrder = async (storeId: string, saved: SavedOrder) => {
  const { data, error } = await requireClient().rpc('get_store_order', {
    p_store_id: storeId,
    p_order_number: saved.orderNumber,
    p_phone: saved.phone,
  })
  if (error) throw error
  return data
}

export const submitOrderPayment = async (storeId: string, saved: SavedOrder, reference: string) => {
  const { error } = await requireClient().rpc('submit_order_payment', {
    p_store_id: storeId,
    p_order_number: saved.orderNumber,
    p_phone: saved.phone,
    p_reference: reference,
  })
  if (error) throw error
}

export const submitOrderReview = async (
  storeId: string,
  saved: SavedOrder,
  itemId: string,
  rating: number,
  comment: string,
) => {
  const { error } = await requireClient().rpc('submit_order_review', {
    p_store_id: storeId,
    p_order_number: saved.orderNumber,
    p_phone: saved.phone,
    p_order_item_id: itemId,
    p_rating: rating,
    p_comment: comment,
  })
  if (error) throw error
}

const lastOrderKey = (storeSlug: string) => `sayara-last-order:${storeSlug}`

export const saveLastOrder = (storeSlug: string, order: SavedOrder) => {
  try {
    window.localStorage.setItem(lastOrderKey(storeSlug), JSON.stringify(order))
  } catch (error) {
    console.warn('Could not remember this order on this device.', error)
  }
}

export const readLastOrder = (storeSlug: string): SavedOrder | null => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(lastOrderKey(storeSlug)) ?? 'null')
    return typeof saved?.orderNumber === 'string' && typeof saved?.phone === 'string' ? saved : null
  } catch {
    return null
  }
}

export const forgetLastOrder = (storeSlug: string) => {
  try {
    window.localStorage.removeItem(lastOrderKey(storeSlug))
  } catch (error) {
    console.warn('Could not forget the last order on this device.', error)
  }
}
