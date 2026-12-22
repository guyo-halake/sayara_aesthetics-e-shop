import { supabase } from './supabase'

const vapidPublicKey: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''

export type PushState = 'on' | 'off' | 'blocked' | 'needs-install' | 'unsupported'

const isSupported = () =>
  Boolean(vapidPublicKey) && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export const getPushState = async (): Promise<PushState> => {
  if (!isSupported()) {
    // iPhones only allow web notifications once the site is on the Home Screen.
    return /iPhone|iPad/.test(navigator.userAgent) ? 'needs-install' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'blocked'
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ? 'on' : 'off'
}

export const enablePush = async (storeId: string, userId: string) => {
  if (!supabase) return
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this site in your browser settings.')
  }
  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  const base64 = vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/')
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)),
  })
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({
    endpoint: endpoint ?? '',
    store_id: storeId,
    user_id: userId,
    p256dh: keys?.p256dh ?? '',
    auth: keys?.auth ?? '',
  })
  if (error) {
    await subscription.unsubscribe()
    throw error
  }
}

export const disablePush = async () => {
  if (!supabase || !isSupported()) return
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
}
