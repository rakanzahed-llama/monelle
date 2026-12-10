import { createFileRoute, redirect } from '@tanstack/react-router'

/** Ask Monelle moved to /ask. Old links, bookmarks and home-screen shortcuts still work. */
export const Route = createFileRoute('/mona')({
  beforeLoad: () => {
    throw redirect({ to: '/ask', replace: true })
  },
})
