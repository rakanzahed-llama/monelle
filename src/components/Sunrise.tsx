/** The sunrise over soft hills at the top of the welcome and early access pages. */
export function Sunrise({ className = '' }: { className?: string }) {
  return (
    <div className={`relative flex-none overflow-hidden md:mt-8 md:rounded-t-[32px] ${className}`} aria-hidden="true">
      <svg viewBox="0 0 390 400" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
        <rect width="390" height="400" fill="var(--peach)" />
        <circle cx="195" cy="250" r="130" fill="var(--peach-2)" />
        <circle cx="195" cy="250" r="88" fill="var(--peach-bar)" />
        <path d="M0 300 Q195 230 390 300 L390 400 L0 400 Z" fill="light-dark(#B9D3C0, #2f4a3b)" />
        <path d="M0 345 Q195 290 390 345 L390 400 L0 400 Z" fill="var(--sage-bar)" />
      </svg>
    </div>
  )
}
