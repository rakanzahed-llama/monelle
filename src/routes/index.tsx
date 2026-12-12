import { Link, createFileRoute } from '@tanstack/react-router'
import { LegalLinks } from '~/components/LegalPage'
import { Logo } from '~/components/Logo'
import { btn } from '~/components/ui'
import { SampleQr } from '~/components/SampleQr'
import { shareMeta } from '~/lib/share-meta'

export const Route = createFileRoute('/')({
  head: () => ({ meta: shareMeta('Monelle · Your household money, made simple', '/') }),
  component: Landing,
})

/** Welcome (M-Welcome): a sunrise over soft hills, then three plain choices. */
function Landing() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col bg-bg">
      <div className="relative h-[clamp(260px,42vh,400px)] flex-none overflow-hidden md:mt-8 md:rounded-t-[32px]" aria-hidden="true">
        <svg viewBox="0 0 390 400" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
          <rect width="390" height="400" fill="var(--peach)" />
          <circle cx="195" cy="250" r="130" fill="var(--peach-2)" />
          <circle cx="195" cy="250" r="88" fill="var(--peach-bar)" />
          <path d="M0 300 Q195 230 390 300 L390 400 L0 400 Z" fill="light-dark(#B9D3C0, #2f4a3b)" />
          <path d="M0 345 Q195 290 390 345 L390 400 L0 400 Z" fill="var(--sage-bar)" />
        </svg>
      </div>
      <div className="relative -mt-8 flex flex-1 flex-col gap-3.5 rounded-t-[32px] bg-bg px-6 pt-8 pb-[calc(34px+env(safe-area-inset-bottom))]">
        <Logo />
        <h1 className="text-[34px] leading-[1.1]">Looking after the money on your own for the first time?</h1>
        <p className="text-[17px] leading-[1.45] text-soft">Monelle is for women after a separation, a divorce or the loss of a partner. You don’t need to know anything about money to start.</p>
        <ul className="grid gap-2 text-[16px]" data-testid="welcome-points">
          {['See what you can spend this week', 'Keep track of bills and support payments', 'Put a little aside, step by step'].map((t) => (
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
          Get started, it’s free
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
