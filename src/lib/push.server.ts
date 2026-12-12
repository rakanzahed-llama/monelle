import { sendNotification, type PushSubscription } from 'web-push'
import { notificationText, type NotificationKind } from './notifications'
import { logServerError } from './errors.server'
import { serverEnv } from './server-env.server'

export interface StoredSubscription {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

/**
 * Replaces an older reminder still waiting on the device, so they never pile up. Apple reads this as
 * base64, so some lengths are refused ("BadWebPushTopic"): 13 letters was, 16 is fine. Tested in push.test.ts.
 */
export const REMINDER_TOPIC = 'monelle-reminder'

export type PushOutcome = 'sent' | 'gone' | 'failed'

/** Push is set up when the server has its keys. */
export function pushConfigured(): boolean {
  const env = serverEnv()
  return !!(env.VAPID_PRIVATE_KEY && env.VITE_VAPID_PUBLIC_KEY && env.VAPID_SUBJECT)
}

/**
 * Sends one reminder to one device. The payload is only the title and wording from
 * notifications.ts (never amounts or details) and whether to use the neutral name and icon.
 * "gone" means the device unsubscribed, so the caller should forget it.
 */
export async function sendReminder(sub: StoredSubscription, kind: NotificationKind, discreet: boolean): Promise<PushOutcome> {
  const env = serverEnv()
  if (!env.VAPID_PRIVATE_KEY || !env.VITE_VAPID_PUBLIC_KEY || !env.VAPID_SUBJECT) return 'failed'
  const { title, body } = notificationText(kind, discreet)
  const subscription: PushSubscription = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }
  try {
    await sendNotification(subscription, JSON.stringify({ title, body, discreet }), {
      vapidDetails: { subject: env.VAPID_SUBJECT, publicKey: env.VITE_VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
      TTL: 12 * 3600,
      urgency: 'normal',
      topic: REMINDER_TOPIC,
    })
    return 'sent'
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 404 || status === 410) return 'gone'
    // Only the push service's host, status code and its one-word reason: never her subscription or wording.
    let host = 'unknown'
    try {
      host = new URL(sub.endpoint).host
    } catch {
      /* not a URL */
    }
    await logServerError('push', new Error(`Push to ${host} failed with status ${status ?? 'none'}${pushReason((e as { body?: unknown }).body)}`))
    return 'failed'
  }
}

/** Apple answers {"reason":"BadWebPushTopic"}. Anything that isn't a single plain word is left out. */
export function pushReason(body: unknown): string {
  try {
    const reason = (JSON.parse(String(body)) as { reason?: unknown } | null)?.reason
    return typeof reason === 'string' && /^[A-Za-z]{1,40}$/.test(reason) ? ` (${reason})` : ''
  } catch {
    return ''
  }
}
