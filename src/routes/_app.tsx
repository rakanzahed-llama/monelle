import { useEffect } from 'react'
import { Link, Outlet, createFileRoute, redirect, useLocation, useRouter } from '@tanstack/react-router'
import { useIsMutating, useQueryClient } from '@tanstack/react-query'
import { Icon } from '~/components/Icon'
import { SheetsProvider } from '~/components/Sheets'
import { CountBadge, MAIN, MORE_GROUPS, MORE_PATHS, moreGroups, navLabel, useLeave, type NavItem } from '~/components/nav'
import { PlusBadge, btn, linkBtn } from '~/components/ui'
import { getViewer } from '~/lib/auth.functions'
import { leaveDemo, resetDemo } from '~/lib/demo'
import { rememberPage } from '~/lib/back'
import { appName, isDiscreetCookie, setDiscreetCookie } from '~/lib/discreet'
import { withTimeLimit } from '~/lib/time-limit'
import { viewerMemory } from '~/lib/viewer'
import { debtMinimumOps, useChange, useHousehold, useIsDemo } from '~/lib/household'

/** Only used in the browser: on the server, every request asks for itself. */
const viewer = viewerMemory(() => withTimeLimit(getViewer()), () => document.cookie)

/** Everything inside the signed-in app. The user is checked on the server on every page: before the first one, and behind the others. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async () => {
    const user = typeof document === 'undefined' ? await withTimeLimit(getViewer()) : await viewer.get(() => window.location.reload())
    if (!user) throw redirect({ to: '/login', replace: true })
    if (user.needsCode) throw redirect({ to: '/verify', replace: true })
    if (!user.onboarded) throw redirect({ to: '/onboarding', replace: true })
    return { user }
  },
  component: AppLayout,
})

/** Once the page is open and quiet, fetches the code of the other pages, so the first tap on each opens straight away too. */
function useReadyPages() {
  const router = useRouter()
  useEffect(() => {
    // She asked her phone to use less data: pages are fetched when she opens them.
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
    let stopped = false
    const t = setTimeout(async () => {
      for (const to of [...MAIN.map((i) => i.to), ...MORE_PATHS]) {
        if (stopped) return
        const route = Object.values(router.routesById).find((r) => r.fullPath === to || r.fullPath === `${to}/`)
        // One at a time. If one can't be fetched now, opening that page tries again and says so if it fails.
        if (route) await Promise.resolve(router.loadRouteChunk(route)).catch(() => undefined)
      }
    }, 1_500)
    return () => {
      stopped = true
      clearTimeout(t)
    }
  }, [router])
}

function AppLayout() {
  const queryClient = useQueryClient()
  const { pathname, hash, state } = useLocation()
  const { user } = Route.useRouteContext()
  // The first page came from the server with its answer. Later pages open without waiting for it.
  useEffect(() => viewer.remember(user), [user])
  useReadyPages()
  // So Back can return her to the page she was just on.
  useEffect(() => rememberPage(state.__TSR_index, pathname), [state.__TSR_index, pathname])
  const household = useHousehold()
  const { change, pending } = useChange()
  const review = household.data?.reviewCount ?? 0
  const { label: leaveLabel, leave } = useLeave()

  // Marks the page while changes are saving (end-to-end tests wait for it to clear).
  const saving = useIsMutating() > 0
  useEffect(() => {
    if (saving) document.documentElement.dataset.saving = 'true'
    else delete document.documentElement.dataset.saving
  }, [saving])

  // Keep "Minimum debt payments" in step with her debts, even if an earlier save was cut short.
  useEffect(() => {
    if (!household.data || pending || household.isFetching) return
    const fix = debtMinimumOps(household.data)
    if (fix.length) change(fix)
  }, [household.data, household.isFetching, pending, change])
  const demo = useIsDemo()
  // Discreet mode follows her profile; the cookie lets this device start neutral next time.
  const discreet = !demo && !!household.data?.profile.discreet_mode
  useEffect(() => {
    if (demo || !household.data) return
    if (isDiscreetCookie(document.cookie) !== discreet) setDiscreetCookie(discreet)
  }, [demo, discreet, household.data])
  const resetExample = () => {
    resetDemo()
    void queryClient.invalidateQueries()
  }
  const onMore = MORE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  // Sidebar: a row is current when the page matches, and for rows that jump to a section, the section too.
  const current = (item: NavItem) => pathname === item.to && (item.hash ? hash === item.hash : !hash || !MORE_GROUPS.some((g) => g.items.some((i) => i.to === item.to && i.hash === hash)))

  const sideRow = (item: NavItem) => (
    <Link
      key={`${item.to}#${item.hash ?? ''}`}
      to={item.to}
      hash={item.hash}
      search={item.to === '/afford' ? { from: 'more' } : undefined}
      aria-current={current(item) ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-[14px] px-3 py-2 font-medium no-underline ${current(item) ? 'bg-sage-bg text-sage-dark' : 'text-ink hover:bg-warm'}`}
    >
      <Icon name={item.icon} />
      <span className="flex-1">{navLabel(item, discreet)}</span>
      {item.count && review > 0 ? <CountBadge n={review} /> : null}
      {item.plus ? <PlusBadge /> : null}
    </Link>
  )

  return (
    <SheetsProvider>
      <div className="grid min-h-screen md:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Main" className="sticky top-0 hidden h-screen flex-col gap-0.5 overflow-auto px-4 py-7 md:flex">
          <Link to="/home" className="soft px-3 pb-4 text-[30px] text-sage no-underline">
            {appName(discreet)}
          </Link>
          {MAIN.map(sideRow)}
          {moreGroups(household.data).map((g) => (
            <div key={g.title} className="mt-4 grid gap-0.5">
              <p className="px-3 pb-1 text-[13px] font-bold tracking-[0.03em] text-soft uppercase">{g.title}</p>
              {g.items.map(sideRow)}
            </div>
          ))}
          <button type="button" onClick={leave} className="mt-6 min-h-11 rounded-[14px] px-3 text-left font-medium text-soft hover:bg-warm">
            {leaveLabel}
          </button>
        </nav>

        <main className="w-full max-w-[1100px] px-5 pb-[calc(116px+env(safe-area-inset-bottom))] md:px-[clamp(20px,4vw,48px)] md:pb-16">
          {demo && (
            <div role="note" className="relative z-[1] mt-[72px] flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[22px] bg-slate-bg px-4 py-3 text-[15px] text-slate md:mt-8">
              <span>
                You’re looking at <b className="font-semibold text-ink">example data</b> for Sarah’s household. Changes stay until you reload.
              </span>
              <span className="flex-1" />
              <button type="button" className={linkBtn.replace('text-sage', 'text-sage-dark')} onClick={resetExample}>
                Reset
              </button>
              <a href="/signup" onClick={() => leaveDemo()} className={btn('solid', 'sm')}>
                Create account
              </a>
            </div>
          )}
          <div className={demo ? 'pt-6 md:pt-10' : 'pt-7 md:pt-16'}>
            <Outlet />
          </div>
        </main>
      </div>

      {/* Phones: a floating tab bar. Ask Monelle is the raised circle in the middle. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-4 bottom-[calc(18px+env(safe-area-inset-bottom))] z-20 flex h-[68px] items-center justify-around rounded-[34px] bg-card px-1.5 shadow-bar md:hidden"
      >
        {MAIN.map((item) =>
          item.to === '/ask' ? (
            <Link
              key={item.to}
              to={item.to}
              aria-label={navLabel(item, discreet)}
              className="-mt-[26px] grid size-14 flex-none place-items-center rounded-full bg-sage text-on-sage no-underline shadow-[0_10px_20px_-8px_rgb(78_122_98/.6)]"
            >
              <Icon name="mona" size={24} />
            </Link>
          ) : (
            <Link key={item.to} to={item.to} className="flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-nav-idle no-underline" activeProps={{ className: '!text-sage' }}>
              <Icon name={item.icon} size={22} />
              {navLabel(item, discreet)}
            </Link>
          ),
        )}
        <Link
          to="/more"
          aria-label={review > 0 ? `More, ${review} new payment${review === 1 ? '' : 's'} to check` : 'More'}
          className={`relative flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline ${onMore ? 'text-sage' : 'text-nav-idle'}`}
        >
          <Icon name="more" size={22} />
          More
          {review > 0 && <span aria-hidden="true" className="absolute top-0.5 right-2.5 size-2.5 rounded-full bg-peach-bar" />}
        </Link>
      </nav>
    </SheetsProvider>
  )
}
