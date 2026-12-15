/**
 * Ask Monelle cost and limits. Prices are Claude Sonnet 5.5 list prices, per million
 * tokens (cache writes at 1.25x input). Fallback models (used only if Sonnet declines
 * a message) are counted at the same rates: an estimate, which is fine for a safety cap.
 */
export const MODEL = 'claude-sonnet-5-5'

const PER_MTOK = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }

export interface TokenUsage {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

export const emptyUsage = (): TokenUsage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite }
}

/** Tokens from an API response's usage, counting every attempt if a fallback model ran. */
export function usageFrom(u: unknown): TokenUsage {
  const one = (x: Record<string, unknown>): TokenUsage => ({
    input: Number(x.input_tokens ?? 0) || 0,
    output: Number(x.output_tokens ?? 0) || 0,
    cacheRead: Number(x.cache_read_input_tokens ?? 0) || 0,
    cacheWrite: Number(x.cache_creation_input_tokens ?? 0) || 0,
  })
  if (!u || typeof u !== 'object') return emptyUsage()
  const iterations = (u as { iterations?: unknown }).iterations
  if (Array.isArray(iterations) && iterations.length) return iterations.reduce<TokenUsage>((t, it) => addUsage(t, one((it ?? {}) as Record<string, unknown>)), emptyUsage())
  return one(u as Record<string, unknown>)
}

/** Estimated cost in US dollars. */
export function costUsd(u: TokenUsage): number {
  const c = (u.input * PER_MTOK.input + u.output * PER_MTOK.output + u.cacheRead * PER_MTOK.cacheRead + u.cacheWrite * PER_MTOK.cacheWrite) / 1_000_000
  return Math.round(c * 1_000_000) / 1_000_000
}

export type LimitReason = 'per_minute' | 'per_month' | 'monthly_cap' | 'app_day' | 'app_month'

/** The start of today (UTC), when Ask Monelle's daily stop for everyone starts again. */
export function dayStartUtc(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
}

/** The start of this calendar month (UTC), when her questions start again. */
export function monthStartUtc(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

/** Questions she has left this month, never below 0. */
export const questionsLeft = (used: number, limit: number) => Math.max(0, limit - used)

/** The line under the Ask Monelle input: "27 of 30 free questions left this month". */
export function allowanceLine(used: number, limit: number, plus: boolean): string {
  const left = questionsLeft(used, limit)
  if (left === 0) return plus ? 'No questions left this month. They start again on the 1st.' : 'No free questions left this month. They start again on the 1st.'
  return `${left} of ${limit} ${plus ? '' : 'free '}question${limit === 1 ? '' : 's'} left this month`
}

export const LIMIT_MESSAGE: Record<LimitReason, string> = {
  per_minute: 'I need a short pause before the next question. Try again in a minute.',
  per_month: 'You’ve used all your questions for this month. They start again on the 1st. Your numbers are still on Home and My month, and everything else in Monelle works as usual.',
  monthly_cap: 'I’ve reached this month’s limit for questions. Everything else in Monelle still works, and I’ll be back on the 1st.',
  // Ask Monelle's stop for everyone together: never her fault, and never a reason to buy Plus.
  app_day: 'I can’t answer questions for the rest of today. This isn’t because of anything you did. Please try again tomorrow. Everything else in Monelle works as usual.',
  app_month: 'I can’t answer questions for the rest of this month. This isn’t because of anything you did. I’ll be back on the 1st. Everything else in Monelle works as usual.',
}
