import { createFileRoute, redirect } from '@tanstack/react-router'

/** Child support moved to /child-support, so it isn't mistaken for customer support. Old links still work. */
export const Route = createFileRoute('/support')({
  beforeLoad: () => {
    throw redirect({ to: '/child-support', replace: true })
  },
})
