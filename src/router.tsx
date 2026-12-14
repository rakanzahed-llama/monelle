import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { ToastProvider } from './components/Toast'
import { reportFailure } from './lib/report-failure'
import { retryOnce } from './lib/time-limit'
import { routeTree } from './routeTree.gen'

export interface RouterContext {
  queryClient: QueryClient
}

export function getRouter() {
  // networkMode 'always': with no signal, say so and offer Try again, instead of waiting quietly for a connection.
  // For changes too, or she'd leave thinking it had saved.
  const queryClient = new QueryClient({
    // Every screen that can't load, and every change that can't save, goes in the private error log.
    queryCache: new QueryCache({ onError: (e) => reportFailure('load', e) }),
    mutationCache: new MutationCache({ onError: (e) => reportFailure('save', e) }),
    defaultOptions: { queries: { staleTime: 30_000, retry: retryOnce, networkMode: 'always', refetchOnReconnect: true }, mutations: { networkMode: 'always' } },
  })
  return createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: 'intent',
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    ),
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
