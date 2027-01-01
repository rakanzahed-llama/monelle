/** The eye button on password boxes: see what she typed, hidden again when it matters. */
import { expect, test, type Page } from '@playwright/test'
import { invited } from './invited'

const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-password-${name}.png` })
}
async function go(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}
const TYPED = 'a-long-password-123'

test('she can show and hide her password when signing in', async ({ page }, info) => {
  await go(page, '/login')
  const box = page.getByLabel(/^Password/)
  await box.fill(TYPED)
  await expect(box).toHaveAttribute('type', 'password')
  await shot(page, '1-hidden', info.project.name)

  const show = page.getByRole('button', { name: 'Show password' })
  const size = (await show.boundingBox())!
  expect(Math.min(size.width, size.height), 'big enough to tap').toBeGreaterThanOrEqual(44)
  await show.click()
  await expect(box).toHaveAttribute('type', 'text')
  await expect(box).toHaveValue(TYPED)
  // She can carry on typing straight away.
  await expect(box).toBeFocused()
  await shot(page, '2-shown', info.project.name)

  await page.getByRole('button', { name: 'Hide password' }).click()
  await expect(box).toHaveAttribute('type', 'password')
})

test('it hides again when she signs in or leaves the page', async ({ page }) => {
  await go(page, '/login')
  const box = page.getByLabel(/^Password/)
  await box.fill(TYPED)
  await page.getByRole('button', { name: 'Show password' }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  // No email typed, so nothing is sent and she stays on the page.
  await expect(page.getByRole('alert')).toHaveText('Please enter a valid email address.')
  await expect(box).toHaveAttribute('type', 'password')

  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(box).toHaveAttribute('type', 'text')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(box).toHaveAttribute('type', 'password')
})

test('it works when making an account too', async ({ page }, info) => {
  await invited(async (signup) => {
    await go(page, signup)
    const box = page.getByLabel(/^Password/)
    await box.fill(TYPED)
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(box).toHaveAttribute('type', 'text')
    await shot(page, '3-signup', info.project.name)
  })
})
