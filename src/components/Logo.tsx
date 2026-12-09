import { APP_ICON, APP_NAME, NEUTRAL_NAME } from '~/lib/discreet'

/**
 * The Monelle logo: the monogram icon and the name (docs/design/logo).
 * In discreet mode (html[data-discreet], set before the first paint) the icon is hidden
 * and the name reads "Notes", so nothing on a checked phone says Monelle.
 */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} data-testid="logo">
      <img src={APP_ICON} alt="" width={40} height={40} className="brand-icon size-10 flex-none rounded-[11px]" />
      <span className="soft text-[22px] leading-none text-sage">
        <span className="brand-name">{APP_NAME}</span>
        <span className="brand-neutral">{NEUTRAL_NAME}</span>
      </span>
    </span>
  )
}
