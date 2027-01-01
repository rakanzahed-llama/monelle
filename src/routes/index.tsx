import { Link, createFileRoute } from '@tanstack/react-router'
import { LegalLinks } from '~/components/LegalPage'
import { Logo } from '~/components/Logo'
import { btn } from '~/components/ui'
import { SampleQr } from '~/components/SampleQr'
import { Sunrise } from '~/components/Sunrise'
import { checkSignup } from '~/lib/early-access.functions'
import { shareMeta } from '~/lib/share-meta'
import { withTimeLimit } from '~/lib/time-limit'

export const Route = createFileRoute('/')({
  // Only changes what the button says. With no quick answer it says "Get started": /signup checks again and leads to the right page.
  loader: () => withTimeLimit(checkSignup({ data: {} }), 1_500).then(
    (s) => ({ open: s.open }),
    () => ({ open: true }),
  ),
  staleTime: Infinity,
  head: () => ({ meta: shareMeta('Monelle · Your household money, made simple', '/') }),
  component: Landing,
})

/** Welcome (M-Welcome): a sunrise over soft hills, then three plain choices. */
function Landing() {
  const { open } = Route.useLoaderData()
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col bg-bg">
      <Sunrise className="h-[clamp(260px,42vh,400px)]" />
      <div className="relative -mt-8 flex flex-1 flex-col gap-3.5 rounded-t-[32px] bg-bg px-6 pt-8 pb-[calc(34px+env(safe-area-inset-bottom))]">
        <Logo />
        <h1 className="text-[34px] leading-[1.1]">Feel good about your money, one small step at a time.</h1>
        <p className="text-[17px] leading-[1.45] text-soft">Monelle is a money companion for women starting a new chapter on their own. It guides you one step at a time, and you can ask it anything along the way.</p>
        <ul className="grid gap-2 text-[16px]" data-testid="welcome-points">
          {['Know what you can spend this week', 'Feel ready for what’s coming up', 'Watch your savings grow, little by little'].map((t) => (
            <li key={t} className="flex items-center gap-2.5">
              <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-sage-bg text-sage">
                <svg width="14" height="14" viewBox="0 0 24 24">
                  <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {t}
            </li>
          ))}
        </ul>
        <div className="min-h-4 flex-1" />
        <Link to="/signup" className={btn('solid', 'md', 'min-h-14 text-[17px]')}>
          {open ? 'Get started, it’s free' : 'Join the early access list'}
        </Link>
        {/* A full page load: /demo turns on demo mode on the server, then opens Home. */}
        <a href="/demo" className={btn('plain', 'md', 'min-h-14 text-[17px]')}>
          See an example first
        </a>
        <Link to="/login" className="inline-flex min-h-11 items-center self-center text-base font-semibold">
          I already have an account
        </Link>
        {/* On a computer: how getting the phone app will look. Phones don't need it. */}
        <SampleQr className="mt-2 hidden md:flex" />
        <LegalLinks className="mt-2 justify-center" />
      </div>
    </main>
  )
}
