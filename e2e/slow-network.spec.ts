import { expect, test, type Page } from '@playwright/test'

/**
 * A weak phone signal: about 400 kb/s with 400 ms delay ("slow 3G"), and no signal at all.
 * Monelle should still open in a reasonable time, and say plainly when it can't reach the server,
 * instead of hanging or showing a blank page. The slow test runs in Chrome only (it's the browser that can slow its network).
 */
async function slow3g(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 })
}

test('on slow 3G the welcome page and the example Home still open', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'network throttling needs Chrome')
  test.setTimeout(90_000)
  await slow3g(page)

  let t = Date.now()
  await page.goto('/', { waitUntil: 'commit' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  const welcome = Date.now() - t
  // Quick exit must work even before everything has loaded.
  await expect(page.getByRole('link', { name: 'Quick exit' })).toBeVisible()

  t = Date.now()
  await page.goto('/demo', { waitUntil: 'commit' })
  await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 30_000 })
  const home = Date.now() - t
  console.log(`slow 3G: welcome ${welcome} ms, example Home ${home} ms`)
})

test('with no signal, signing in says so plainly', async ({ page, context }) => {
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await context.setOffline(true)
  await page.getByLabel('Email').fill('someone@example.com')
  await page.getByLabel(/^Password/).fill('a-long-password-123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  // A clear message on screen, not a spinner that never ends.
  // It's the connection, so it must not say her password is wrong.
  await expect(page.getByRole('alert')).toContainText('We couldn’t reach Monelle just now.', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  await context.setOffline(false)
})
