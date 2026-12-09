const N = 25

/** A fixed, random-looking grid with the three corner squares of a QR code. It is not a real code: no phone can read it. */
function modules(): boolean[][] {
  let seed = 7
  const next = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const grid = Array.from({ length: N }, () => Array.from({ length: N }, () => next() > 0.52))
  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r
        const cc = c0 + c
        if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue
        const ring = r === 0 || r === 6 || c === 0 || c === 6
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4
        grid[rr]![cc] = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (ring || core)
      }
  }
  finder(0, 0)
  finder(0, N - 7)
  finder(N - 7, 0)
  return grid
}

const GRID = modules()

/**
 * "Get Monelle on your phone", for computers only. The code is a sample, clearly
 * marked, until the phone app is in the app stores.
 */
export function SampleQr({ className }: { className?: string }) {
  return (
    <div className={`items-center gap-4 rounded-[22px] bg-card p-4 shadow-card ${className ?? ''}`} data-testid="sample-qr">
      <div className="relative flex-none" role="img" aria-label="Sample code, not a real one">
        <svg viewBox={`-2 -2 ${N + 4} ${N + 4}`} width="104" height="104" className="block opacity-60" aria-hidden="true">
          <rect x="-2" y="-2" width={N + 4} height={N + 4} rx="2" fill="#fff" />
          {GRID.flatMap((row, r) => row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c} y={r} width="1.02" height="1.02" fill="#3A2E2B" /> : null)))}
        </svg>
        <span className="absolute inset-x-[-6px] top-1/2 -translate-y-1/2 -rotate-12 rounded-md bg-amber px-1 py-0.5 text-center text-[12px] font-bold tracking-[0.06em] text-card uppercase">Sample</span>
      </div>
      <div className="min-w-0">
        <p className="text-[17px] font-semibold">Get Monelle on your phone</p>
        <p className="mt-0.5 text-[15px] text-soft">Open your phone’s camera and point it at the code.</p>
        <p className="mt-1.5 text-[13px] text-soft">This is a sample. The phone app isn’t ready yet, so there’s nothing to scan.</p>
      </div>
    </div>
  )
}
