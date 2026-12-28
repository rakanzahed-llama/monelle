/** Every tap shows at once: pages don't wait for the server, and a slow one says it's on its way. */
import { expect, test, type Page } from '@playwright/test'

// Requests that pass through the service worker can't be held back by a test.
test.use({ serviceWorkers: 'block' })

async function demo(page: Page) {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}
const menu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name, exact: true })
/** Waits until the other pages' code has been fetched. */
const settled = (page: Page) => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(2_500))

test('pages open even while the server hasn’t answered', async ({ page }) => {
  await demo(page)
  await settled(page)
  await page.route('**/_serverFn/**', () => undefined) // never answers
  await menu(page, 'My month').click()
  await expect(page).toHaveURL(/\/budget$/, { timeout: 2_000 })
  await expect(page.getByRole('heading', { level: 1, name: /month/i })).toBeVisible({ timeout: 2_000 })
  await menu(page, 'Goals').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your goals' })).toBeVisible({ timeout: 2_000 })
  await expect(page.getByTestId('opening')).toHaveCount(0)
})

test('someone signed out elsewhere is still sent to sign in', async ({ page, context }) => {
  await demo(page)
  await settled(page)
  // The server no longer knows her, though this phone still thinks she's signed in.
  // The page opens from memory; by the time the server answers, she isn't signed in any more.
  let asked = 0
  await page.route('**/_serverFn/**', async (r) => {
    asked++
    await context.clearCookies()
    const headers = await r.request().allHeaders()
    const sent = Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(':') && !['cookie', 'host', 'connection', 'accept-encoding'].includes(k)))
    const res = await fetch(r.request().url(), { headers: { ...sent, 'sec-fetch-site': 'same-origin' } })
    await r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) })
  })
  await menu(page, 'Goals').click()
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 })
  expect(asked).toBeGreaterThan(0)
})

test('with the sign-in gone from this device, no page opens from memory', async ({ page, context }) => {
  await demo(page)
  await settled(page)
  await context.clearCookies()
  await menu(page, 'Goals').click()
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 })
})

test('a page that takes a while shows a moving line', async ({ page }) => {
  // Hold back the Goals page's code.
  let release = () => undefined as void
  const held = new Promise<void>((r) => (release = r))
  await page.route(/\/assets\/goals\.index-.*\.js/, async (r) => {
    await held
    await r.continue()
  })
  await demo(page)
  await menu(page, 'Goals').click()
  await expect(page.getByTestId('opening')).toBeVisible()
  await expect(page.getByTestId('opening')).toHaveCSS('opacity', '1')
  release()
  await expect(page.getByRole('heading', { level: 1, name: 'Your goals' })).toBeVisible()
  await expect(page.getByTestId('opening')).toHaveCount(0)
})

test('a button changes the moment it’s pressed', async ({ page }) => {
  await demo(page)
  const link = menu(page, 'Goals')
  const box = (await link.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(link).toHaveCSS('opacity', '1')
  await page.mouse.down()
  await expect(link).toHaveCSS('opacity', '0.6')
  await page.mouse.up()
})

test('tapping Back twice by accident goes back once', async ({ page }) => {
  await demo(page)
  await settled(page)
  await menu(page, 'My month').click()
  await expect(page).toHaveURL(/\/budget$/)
  await menu(page, 'Goals').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your goals' })).toBeVisible()
  await page.getByRole('link', { name: 'Back' }).dblclick()
  await expect(page).toHaveURL(/\/budget$/)
  await page.waitForTimeout(600)
  await expect(page).toHaveURL(/\/budget$/)
})
