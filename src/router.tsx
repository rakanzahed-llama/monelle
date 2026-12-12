import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { ToastProvider } from './components/Toast'
import { retryOnce } from './lib/time-limit'
import { routeTree } from './routeTree.gen'

export interface RouterContext {
  queryClient: QueryClient
}

export function getRouter() {
  // networkMode 'always': with no signal, say so and offer Try again, instead of waiting quietly for a connection.
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: retryOnce, networkMode: 'always', refetchOnReconnect: true } } })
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
