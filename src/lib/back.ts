/**
 * Back returns her to the page she was just on, not to a fixed one.
 * We remember which page sits at each step of this tab's history, only in memory
 * (nothing is saved on the device). Only pages inside the app are remembered, so
 * Back never leads to sign-in or setup.
 */
const seen: (string | undefined)[] = []

/** Called for every page inside the app: `index` is its place in the tab's history. */
export function rememberPage(index: number | undefined, pathname: string, pages = seen) {
  // The browser doesn't always give one, for example after a plain jump within a page.
  if (index === undefined) return
  pages[index] = pathname
  // Going somewhere new from here forgets the pages that came after.
  pages.length = index + 1
}

/**
 * How many steps to go back (a minus number) to reach the last different page.
 * Jumps within one page (a letter in Money words) are skipped. 0: we don't know
 * of one, for example when she opened this page from a reminder.
 */
export function stepsBack(index: number | undefined, pages = seen): number {
  if (index === undefined) return 0
  for (let i = index - 1; i >= 0; i--) {
    if (pages[i] === undefined) return 0
    if (pages[i] !== pages[index]) return i - index
  }
  return 0
}
