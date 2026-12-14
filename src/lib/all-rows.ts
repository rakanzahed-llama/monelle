/** The database returns at most this many rows per request, without saying there are more. */
export const PAGE_ROWS = 1000

type Page<T> = { data: T[] | null; error: unknown }

/**
 * Every row, a page at a time, for lists that can grow past 1,000. The query must be in an order
 * where no two rows tie (end with `id`), or a row could be missed between pages. Throws if any page fails.
 */
export async function allRows<T>(query: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await query(from, from + PAGE_ROWS - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < PAGE_ROWS) return out
  }
}
