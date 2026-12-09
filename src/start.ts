import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { publicEnv } from '~/lib/env'

const supabase = new URL(publicEnv.VITE_SUPABASE_URL)

/**
 * Content Security Policy. Scripts and styles are this site's own (plus Google Fonts);
 * data goes only to this site and Supabase. Plaid's bank sign-in (Monelle Plus) is the
 * one outside script and frame, loaded only when she taps "Connect your bank". Inline scripts are allowed because quick
 * exit, the app lock and discreet mode must run before the page paints.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.plaid.com/link/v2/stable/link-initialize.js",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  // In development, Vite's live reload also needs a websocket.
  `connect-src 'self' ${supabase.origin} wss://${supabase.host} https://production.plaid.com https://sandbox.plaid.com${import.meta.env.DEV ? ' ws: wss:' : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src https://cdn.plaid.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

/** Security headers on every page and server response. */
const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  const result = await next()
  const h = result.response.headers
  h.set('Content-Security-Policy', CSP)
  h.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('X-Frame-Options', 'DENY')
  h.set('Referrer-Policy', 'no-referrer')
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()')
  h.set('Cross-Origin-Opener-Policy', 'same-origin')
  // Pages can show her numbers: never keep them in a shared or browser cache.
  if ((h.get('Content-Type') ?? '').includes('text/html') && !h.has('Cache-Control')) h.set('Cache-Control', 'private, no-store')
  return result
})

/** Server functions only accept calls from Monelle's own pages. */
const csrf = createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === 'serverFn' })

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, securityHeaders],
}))
