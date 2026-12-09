// web-push 4 ships without types; only what Monelle uses is declared here.
declare module 'web-push' {
  export interface PushSubscription {
    endpoint: string
    keys: { p256dh: string; auth: string }
  }
  export interface RequestOptions {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string }
    TTL?: number
    urgency?: 'very-low' | 'low' | 'normal' | 'high'
    topic?: string
  }
  export interface SendResult {
    statusCode: number
    body: string
    headers: Record<string, string>
  }
  export class WebPushError extends Error {
    statusCode: number
    body: string
    endpoint: string
  }
  export function sendNotification(subscription: PushSubscription, payload?: string | Buffer | null, options?: RequestOptions): Promise<SendResult>
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
}
