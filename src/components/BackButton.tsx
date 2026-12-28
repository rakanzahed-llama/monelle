import { Link, useRouter } from '@tanstack/react-router'
import { Icon } from '~/components/Icon'
import { stepsBack } from '~/lib/back'

export type BackTo = '/' | '/more' | '/money' | '/home' | '/learn' | '/profile' | '/goals' | '/budget'

/** A second tap this soon is the same tap again (she wasn't sure the first one worked), not a wish to go back twice. */
const SAME_TAP_MS = 400
let lastTap = -Infinity

/**
 * The round Back arrow at the top of every page but Home. It returns to the page she was just on,
 * where she left it. `to` is only for when there isn't one (she opened this page from a reminder).
 * `anyPage`: for public pages (privacy, terms), which open from sign-up too.
 */
export function BackButton({ to, anyPage = false }: { to: BackTo; anyPage?: boolean }) {
  const { history } = useRouter()
  return (
    <Link
      to={to}
      replace
      aria-label="Back"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        if (e.timeStamp - lastTap < SAME_TAP_MS) return e.preventDefault()
        lastTap = e.timeStamp
        const steps = anyPage ? (history.canGoBack() ? -1 : 0) : stepsBack(history.location.state.__TSR_index)
        if (steps === 0) return
        e.preventDefault()
        history.go(steps)
      }}
      className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card"
    >
      <Icon name="back" size={20} strokeWidth={2} />
    </Link>
  )
}
