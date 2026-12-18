/** A new Monelle went live while the page was open: the old screen files are gone. The router reloads once. */
import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

/**
 * The Forgot password screen's file is gone for the page that's open, as after a release.
 * `fixed`: a page opened after that gets the new file. Otherwise it stays gone.
 */
async function releaseWhileOpen(page: Page, fixed: boolean) {
  const seen = { opens: 0, reports: 0 }
  await page.route(/\/assets\/forgot-password[^/]*\.js$/, (route) => {
    if (fixed && seen.opens > 0) return route.fallback()
    return route.fulfill({ status: 404, body: 'Not found' })
  })
  page.on('request', (r) => {
    if (r.resourceType() === 'document' && r.frame() === page.mainFrame()) seen.opens++
  })
  await page.route('**/_serverFn/**', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    seen.reports++
    return route.abort()
  })
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  seen.opens = 0
  seen.reports = 0
  return seen
}

test('a screen from the old version loads the new version, once, and works', async ({ page }) => {
  const seen = await releaseWhileOpen(page, true)
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await expect(page.getByRole('heading', { name: 'Forgot your password' })).toBeVisible({ timeout: 15_000 })
  expect(seen.opens).toBe(1)
  expect(seen.reports).toBe(0)
})

test('if it’s still missing, it says the problem is ours and never reloads over and over', async ({ page }) => {
  const seen = await releaseWhileOpen(page, false)
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('That’s on us, not you.', { exact: false })).toBeVisible()
  await page.waitForTimeout(3_000)
  expect(seen.opens).toBe(1)
})

test('when Monelle doesn’t answer, it says we couldn’t reach Monelle', async ({ page }) => {
  const seen = await releaseWhileOpen(page, false)
  await page.route('**/api/health', (route) => route.abort('internetdisconnected'))
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await expect(page.getByRole('heading', { name: 'We couldn’t reach Monelle' })).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(2_000)
  expect(seen.opens).toBe(1)
})
