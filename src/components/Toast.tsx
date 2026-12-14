import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

interface ToastApi {
  show(message: string, undo?: () => void): void
  /** Takes away what's showing, so its Undo can't be mistaken for something newer. */
  hide(): void
}

const Ctx = createContext<ToastApi>({ show: () => {}, hide: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; undo?: () => void; n: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const show = useCallback((message: string, undo?: () => void) => {
    setToast((t) => ({ message, undo, n: (t?.n ?? 0) + 1 }))
  }, [])

  const hide = useCallback(() => setToast(null), [])
  const api = useMemo(() => ({ show, hide }), [show, hide])

  useEffect(() => {
    if (!toast) return
    clearTimeout(timer.current)
    // Longer messages stay a little longer, so there's time to read them.
    timer.current = setTimeout(() => setToast(null), Math.max(5000, toast.message.length * 80))
    return () => clearTimeout(timer.current)
  }, [toast])

  return (
    <Ctx.Provider value={api}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-8">
        {toast && (
          <div key={toast.n} className="pointer-events-auto flex max-w-[92vw] items-center gap-3 rounded-[22px] bg-ink px-4 py-2.5 text-sm text-bg">
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="min-h-9 font-bold underline"
                onClick={() => {
                  toast.undo?.()
                  setToast(null)
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  )
}
