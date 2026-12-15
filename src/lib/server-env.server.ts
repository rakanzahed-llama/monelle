import { z } from 'zod'

/**
 * Server-only secrets and settings. Import only from server functions and server
 * routes. Nothing here has a VITE_ prefix, so Vite never puts it in the browser bundle.
 */
/** A blank line in .env (NAME=) counts as not set. */
const unset = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema)

const ServerEnv = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is missing'),
  /** Ask Monelle. Without it, Ask Monelle says it isn't set up (the rest of the app works). */
  ANTHROPIC_API_KEY: z.string().min(20).optional(),
  /** Push reminders (web push). Without them, reminders are off. */
  VAPID_PRIVATE_KEY: z.string().min(20).optional(),
  VITE_VAPID_PUBLIC_KEY: z.string().min(20).optional(),
  /**
   * A contact for push services: your site address (https://...) or mailto:. Apple
   * refuses localhost, so on the live site (Vercel) it's treated as not set and
   * reminders say they aren't set up. Fine on your computer.
   */
  VAPID_SUBJECT: z
    .string()
    .regex(/^(https:\/\/|mailto:)/)
    .optional()
    .catch(undefined)
    .transform((v) => (v && process.env.VERCEL && /^https:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/.test(v) ? undefined : v)),
  /** Vercel sends it with each scheduled run; the reminders job refuses requests without it. */
  CRON_SECRET: z.string().min(16).optional(),
  /** Monthly Ask Monelle spend per user, in US dollars: free, and with Monelle Plus. */
  MONA_AI_MONTHLY_CAP_USD: z.coerce.number().positive().default(1.5),
  MONA_PLUS_MONTHLY_CAP_USD: z.coerce.number().positive().default(4),
  /**
   * Ask Monelle stops answering everyone when all questions together cost this much today (UTC),
   * or this month, in US dollars. A hard stop, unlike the ALERT_AI_* emails. Keep them above those.
   */
  MONA_APP_DAILY_CAP_USD: z.coerce.number().positive().default(20),
  MONA_APP_MONTHLY_CAP_USD: z.coerce.number().positive().default(300),
  /** Questions per user per minute, and per calendar month (free, and with Monelle Plus). */
  MONA_AI_PER_MINUTE: z.coerce.number().int().positive().default(6),
  MONA_AI_PER_MONTH: z.coerce.number().int().positive().default(30),
  MONA_PLUS_PER_MONTH: z.coerce.number().int().positive().default(100),
  /** Live bank connections in the US (Monelle Plus). Without both keys, "Connect your bank" says it's coming soon. */
  PLAID_CLIENT_ID: z.string().min(8).optional(),
  PLAID_SECRET: z.string().min(8).optional(),
  /** sandbox: Plaid's test banks only. production: real banks (needs Plaid's approval). */
  PLAID_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  /** The daily alert email to whoever runs Monelle (counts only). Without all three, no email is sent.
      A mistyped value only turns the alert off (the job reports which one); it never stops the app. */
  RESEND_API_KEY: unset(z.string().trim().min(10).optional()).catch(undefined),
  ALERT_EMAIL_TO: unset(z.string().trim().email().optional()).catch(undefined),
  ALERT_EMAIL_FROM: unset(z.string().trim().min(3).optional()).catch(undefined),
  /** Alert when Ask Monelle costs more than this in a day, or in a month (US dollars, all users together). */
  ALERT_AI_DAILY_USD: unset(z.coerce.number().positive().default(5)).catch(5),
  ALERT_AI_MONTHLY_USD: unset(z.coerce.number().positive().default(100)).catch(100),
})
export type ServerEnv = z.infer<typeof ServerEnv>

/**
 * True on the live site (Vercel), false on a computer. Tests and local runs use the real database,
 * so anything that reaches other people (the daily reminders) must check this first.
 */
export function isHosted(): boolean {
  return !!(process.env.VERCEL || process.env.VERCEL_GIT_COMMIT_SHA)
}

/** Recorded with each error: the commit on the live site, 'local' on a computer (left out of the alert email). */
export const LOCAL_RELEASE = 'local'
export function releaseName(): string {
  return isHosted() ? (process.env.VERCEL_GIT_COMMIT_SHA || 'hosted').slice(0, 12) : LOCAL_RELEASE
}

let cached: ServerEnv | null = null

export function serverEnv(): ServerEnv {
  if (cached) return cached
  // Local runs: read .env.local if the host hasn't set the variables (deploy targets set them).
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      process.loadEnvFile('.env.local')
    } catch {
      /* no file: rely on the host's environment */
    }
  }
  cached = ServerEnv.parse(process.env)
  return cached
}
