import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { BackButton } from '~/components/BackButton'

/** Layout for the privacy policy and terms: readable on a phone, with the draft notice on top. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[72ch] px-4 pt-16 pb-24">
      <div className="flex items-center gap-3">
        <BackButton to="/" anyPage />
        <Link to="/" className="font-heading text-[28px] font-semibold text-sage no-underline">
          Monelle
        </Link>
      </div>
      <p role="note" className="mt-6 rounded-[12px] bg-amber-bg px-4 py-3 text-sm">
        <b>Draft for legal review.</b> This page is a starting point written for Monelle’s lawyer to review and complete. Items in [brackets] still need to be filled in.
      </p>
      <h1 className="mt-6">{title}</h1>
      <p className="mt-2 text-sm text-soft">Last updated {updated}</p>
      <div className="mt-6 leading-[1.65] [&_h2]:mt-8 [&_h2]:mb-2 [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
      <p className="mt-10 text-sm text-soft">
        <Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms of use</Link> · <Link to="/">Home</Link>
      </p>
    </main>
  )
}

/** Small links for the bottom of public pages. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`flex flex-wrap gap-1 text-sm text-soft ${className}`}>
      <Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link>
    </p>
  )
}
