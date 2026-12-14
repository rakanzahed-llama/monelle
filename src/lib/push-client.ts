/** Turning push reminders on and off in this browser. */
import { publicEnv } from './env'
import { reportFailure } from './report-failure'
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

/** Asks permission, subscribes this device and saves it. Returns why if it couldn't: 'blocked' is this phone or browser refusing, anything else is what went wrong. */
export async function turnOnReminders(db: Supabase): Promise<'on' | 'denied' | 'blocked' | { error: unknown }> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  let sub: PushSubscription
  try {
    const reg = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicEnv.VITE_VAPID_PUBLIC_KEY!) }))
  } catch {
    return 'blocked'
  }
  const json = sub.toJSON()
  const { error } = await db.from('push_subscriptions').upsert({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }, { onConflict: 'user_id,endpoint' })
  if (!error) return 'on'
  // Not saved, so nothing would ever arrive: don't let this device look as if reminders are on.
  await sub.unsubscribe().catch(() => undefined)
  reportFailure('reminders', error)
  return { error }
}

/**
 * Stops reminders on this device and forgets it. Either half is enough to stop them: this device
 * unsubscribing, or us forgetting it. Returns what went wrong only if neither worked, so they may still come.
 */
export async function turnOffReminders(db: Supabase | null): Promise<{ error: unknown } | null> {
  let sub: PushSubscription | null
  try {
    sub = await currentSubscription()
  } catch (error) {
    reportFailure('reminders', error)
    return { error }
  }
  if (!sub) return null
  const forgot = db ? (await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)).error : new Error('Not asked')
  if (db && forgot) reportFailure('reminders', forgot)
  const stopped = await sub.unsubscribe().catch(() => false)
  return stopped || !forgot ? null : { error: forgot }
}
