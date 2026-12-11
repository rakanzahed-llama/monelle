/**
 * Vercel Speed Insights: how fast pages load on real phones (Core Web Vitals). No cookies and
 * nothing about her: before anything is sent, the address keeps only the page, with ids
 * (a goal, a shared owner) replaced by ":id", and no search part (?next=…) or #.
 */
const ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i

export function anonymousPage(url: string): string {
  const u = new URL(url)
  const path = u.pathname
    .split('/')
    .map((part) => (ID.test(part) ? ':id' : part))
    .join('/')
  return `${u.origin}${path}`
}

/**
 * The page's name for Speed Insights, from the router's route id: layout parts ("_app") are left
 * out and each changing part ("$id") is shown as ":id". "/_app/goals/$id" becomes "/goals/:id".
 */
export function pageRoute(routeId: string | undefined): string | null {
  if (!routeId || routeId === '__root__') return null
  const parts = routeId
    .split('/')
    .filter((p) => p && !p.startsWith('_'))
    .map((p) => (p.startsWith('$') ? `:${p.slice(1) || 'path'}` : p))
  return `/${parts.join('/')}`
}
