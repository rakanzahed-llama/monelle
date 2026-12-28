/// <reference types="vite/client" />
import { useEffect, useState, type ReactNode, useSyncExternalStore } from 'react'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext, useRouter, useRouterState, type ErrorComponentProps } from '@tanstack/react-router'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { AppLock } from '~/components/AppLock'
import { QuickExit, quickExitScript } from '~/components/QuickExit'
import { btn } from '~/components/ui'
import { lockScript } from '~/lib/app-lock'
import { isConnection } from '~/lib/failures'
import { installErrorReporting, report } from '~/lib/report-client'
import { anonymousPage, pageRoute } from '~/lib/speed'
import { isMissingFile, monelleAnswers } from '~/lib/missing-file'
import { pageStarted, startGuardScript } from '~/lib/start-guard'
import { APP_ICON, discreetScript } from '~/lib/discreet'
import type { RouterContext } from '~/router'
import appCss from '~/styles/app.css?url'

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'referrer', content: 'no-referrer' },
      { name: 'theme-color', content: '#fbf5ef' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      { name: 'apple-mobile-web-app-title', content: 'Monelle' },
      { title: 'Monelle' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: APP_ICON, id: 'app-icon' },
      { rel: 'apple-touch-icon', href: '/icons/monelle-180.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
    // Run before the first paint: quick exit, the app lock cover, discreet mode, and a reload if the page can't start.
    scripts: [{ children: quickExitScript }, { children: lockScript }, { children: discreetScript }, { children: startGuardScript }],
  }),
  shellComponent: RootDocument,
  component: () => <Outlet />,
  errorComponent: AppError,
})

/** Shown if a page fails. The error goes to the private, scrubbed error log. */
function AppError({ error, reset }: ErrorComponentProps) {
  const router = useRouter()
  // A file of ours still missing after the router's reload: blame her connection only if Monelle doesn't answer.
  const missing = isMissingFile(error)
  const [answers, setAnswers] = useState<boolean | null>(null)
  useEffect(() => {
    if (missing) void monelleAnswers().then(setAnswers)
  }, [missing])
  const offline = missing ? answers === false : isConnection(error)
  useEffect(() => report(error, true), [error])
  return (
    <main className="grid min-h-[70vh] place-items-center px-4">
      <div className="max-w-[420px] text-center">
        <h1 className="text-[30px]">{offline ? 'We couldn’t reach Monelle' : 'Something went wrong'}</h1>
        <p className="mt-3 text-soft">{offline ? 'Check that you’re connected to the internet, then tap Try again. Your information is safe.' : 'That’s on us, not you. Your information is safe. Tap Try again, or go back to Home.'}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" className={btn('solid')} onClick={() => void router.invalidate().finally(reset)}>
            Try again
          </button>
          <a href="/home" className={btn('ghost')}>
            Home
          </a>
        </div>
      </div>
    </main>
  )
}

const never = () => () => undefined

/** A moving line at the top while the page she tapped is still loading. Shows only after a moment (app.css). */
function OpeningBar() {
  const opening = useRouterState({ select: (s) => s.isLoading })
  // Never in the page the server sends: that one has already loaded.
  const started = useSyncExternalStore(never, () => true, () => false)
  useEffect(() => {
    // iPhones only show a tap on a button (:active) when the page listens for touches.
    const listen = () => undefined
    document.addEventListener('touchstart', listen, { passive: true })
    return () => document.removeEventListener('touchstart', listen)
  }, [])
  return started && opening ? <div className="opening-bar" data-testid="opening" aria-hidden="true" /> : null
}

function RootDocument({ children }: { children: ReactNode }) {
  const routeId = useRouterState({ select: (s) => s.matches.at(-1)?.routeId })
  const route = pageRoute(routeId)
  // Marks the page as ready to use once the app has loaded (end-to-end tests wait for it).
  useEffect(() => pageStarted(), [])
  useEffect(() => installErrorReporting(), [])
  // Lets Monelle be installed and show reminders. The worker caches nothing.
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }, [])
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <QuickExit />
        {/* iPhone Safari: keeps the page from showing behind the clock (app.css). Not on the opening page, where the sunrise runs to the top. */}
        {routeId !== '/' && <div data-top-strip="" aria-hidden="true" />}
        <OpeningBar />
        {children}
        <AppLock />
        <Scripts />
        {/* Page speed on real phones, from Monelle's own address (no cookies, no ids). Live site only. */}
        {import.meta.env.PROD && <SpeedInsights route={route} beforeSend={(e) => ({ ...e, url: anonymousPage(e.url) })} />}
      </body>
    </html>
  )
}
