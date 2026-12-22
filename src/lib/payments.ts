import { requireClient, type SavedOrder } from './orders'

const callPaystack = async (body: Record<string, unknown>) => {
  const { data, error } = await requireClient().functions.invoke('paystack', { body })
  if (error) {
    const response = (error as { context?: unknown }).context
    const details = response instanceof Response ? await response.json().catch(() => null) : null
    throw new Error(details?.error ?? 'OTHER')
  }
  return data
}

export const startOnlinePayment = async (
  storeId: string, saved: SavedOrder, method: 'mpesa' | 'card', payPhone: string,
): Promise<{ reference: string; url: string | null }> => callPaystack({
  action: 'start',
  store_id: storeId,
  order_number: saved.orderNumber,
  phone: saved.phone,
  method,
  pay_phone: payPhone,
})

export const checkOnlinePayment = async (reference: string): Promise<'paid' | 'failed' | 'waiting'> =>
  (await callPaystack({ action: 'check', reference })).status

// Remembers, for one page only, that this order was just placed and should ask for payment.
const autoPayKey = 'sayara-pay-now'

// payPhone is the M-Pesa number chosen at checkout (empty for a card).
export const requestAutoPay = (orderNumber: string, payPhone: string) => {
  try {
    window.sessionStorage.setItem(autoPayKey, JSON.stringify({ orderNumber, payPhone }))
  } catch (error) {
    console.warn('The payment will not start by itself.', error)
  }
}

/** The number to send the prompt to, once, right after placing; null otherwise. */
export const takeAutoPay = (orderNumber: string): { payPhone: string } | null => {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(autoPayKey) ?? 'null') as
      { orderNumber?: string; payPhone?: string } | null
    if (saved?.orderNumber !== orderNumber) return null
    window.sessionStorage.removeItem(autoPayKey)
    return { payPhone: saved.payPhone ?? '' }
  } catch {
    return null
  }
}
