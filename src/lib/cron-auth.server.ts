import { timingSafeEqual } from 'node:crypto'

/** Scheduled jobs: Vercel sends `Bearer <CRON_SECRET>`. Compared in constant time. */
export function cronAuthorised(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
