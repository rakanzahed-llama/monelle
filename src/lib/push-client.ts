/** Turning push reminders on and off in this browser. */
import { publicEnv } from './env'
import type { Supabase } from './supabase/client'

export type PushSupport = 'ok' | 'install-first' | 'unsupported' | 'not-configured'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export function pushSupport(): PushSupport {
  if (!publicEnv.VITE_VAPID_PUBLIC_KEY) return 'not-configured'
  // On iPhone and iPad, web reminders only work once Monelle is added to the Home Screen.
  if (isIos() && !standalone()) return 'install-first'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  return 'ok'
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** This device's subscription, if reminders are on here. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Asks permission, subscribes this device and saves it. Returns why if it couldn't. */
export async function turnOnReminders(db: Supabase): Promise<'on' | 'denied' | 'failed'> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  try {
    const reg = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicEnv.VITE_VAPID_PUBLIC_KEY!) }))
    const json = sub.toJSON()
    const { error } = await db.from('push_subscriptions').upsert({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }, { onConflict: 'user_id,endpoint' })
    return error ? 'failed' : 'on'
  } catch {
    return 'failed'
  }
}

/** Stops reminders on this device and forgets it. */
export async function turnOffReminders(db: Supabase | null): Promise<void> {
  const sub = await currentSubscription().catch(() => null)
  if (!sub) return
  if (db) await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe().catch(() => undefined)
}
