/** A page that crashes while opening reloads itself once, and only once. */
import { expect, test, type Page } from '@playwright/test'

// Requests that pass through the service worker can't be changed by a test in the iPhone browser.
test.use({ serviceWorkers: 'block' })

/** Counts page opens, and breaks the app's start-up code on the first `broken` of them. */
async function breakStart(page: Page, broken: number, how: 'crash' | 'missing' = 'crash') {
  const seen = { opens: 0, reports: 0 }
  await page.route('**/login', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    seen.opens++
    if (seen.opens > broken) return route.fallback()
    const res = await route.fetch()
    const html = await res.text()
    // crash: the start-up data is gone, as in the real crash. missing: the app's file can't be found.
    const bad = how === 'crash' ? html.replace(/<script type="module"/, '<script>delete self.$_TSR</script><script type="module"') : html.replace(/(<script type="module"[^>]*src="\/assets\/)[^"]+/, '$1gone.js')
    expect(bad).not.toBe(html)
    return route.fulfill({ response: res, body: bad })
  })
  await page.route('**/_serverFn/**', (route) => {
    const body = route.request().postData() ?? ''
    if (body.includes('Page did not start and was reloaded')) seen.reports++
    // Crashes made by this test stay out of the real error log.
    return route.request().method() === 'POST' ? route.abort() : route.fallback()
  })
  return seen
}

for (const how of ['crash', 'missing'] as const)
  test(`a page that can’t start reloads itself and then works (${how})`, async ({ page }) => {
    const seen = await breakStart(page, 1, how)
    await page.goto('/login')
    await page.locator('html[data-ready]').waitFor({ state: 'attached', timeout: 15_000 })
    expect(seen.opens).toBe(2)
    await expect.poll(() => seen.reports).toBe(1)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toHaveText('Please enter a valid email address.')
  })

test('it never reloads over and over', async ({ page }) => {
  const seen = await breakStart(page, 99)
  await page.goto('/login')
  await expect.poll(() => seen.opens, { timeout: 15_000 }).toBe(2)
  await page.waitForTimeout(8_000)
  expect(seen.opens).toBe(2)
})

test('it never brings the page back after quick exit', async ({ page }) => {
  const seen = await breakStart(page, 99, 'missing')
  // The weather page never answers, so Monelle's emptied page stays open long enough to check.
  await page.route('https://www.google.com/**', () => undefined)
  await page.goto('/login', { waitUntil: 'commit' })
  await page.getByRole('link', { name: 'Quick exit' }).click({ noWaitAfter: true })
  await new Promise((r) => setTimeout(r, 6_000))
  expect(seen.opens).toBe(1)
})

test('a page that starts normally is left alone', async ({ page }) => {
  const seen = await breakStart(page, 0)
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.evaluate(() => setTimeout(() => { throw new Error('later') }, 0))
  await page.waitForTimeout(5_000)
  expect(seen.opens).toBe(1)
  expect(seen.reports).toBe(0)
})
