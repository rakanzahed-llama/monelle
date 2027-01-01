/** Pop-ups never fill the screen, and the way out is always in sight. */
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review

async function open(page: Page, path: string) {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  if (path !== '/home') await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

const POPUPS: { name: string; path: string; tap: (p: Page) => Promise<void>; save: string }[] = [
  { name: 'who pays', path: '/agreements', tap: (p) => p.getByRole('button', { name: /School trips and lunches/ }).click(), save: 'Save' },
  { name: 'agreement', path: '/agreements', tap: (p) => p.getByRole('button', { name: 'Add an agreement' }).click(), save: 'Save' },
  { name: 'change agreement', path: '/agreements', tap: (p) => p.getByTestId('arrangements').getByRole('button', { name: /Phone plan/ }).first().click(), save: 'Save' },
  { name: 'spent', path: '/home', tap: (p) => p.getByRole('button', { name: 'I spent something' }).first().click(), save: 'Add it' },
  { name: 'debt', path: '/money', tap: (p) => p.getByRole('button', { name: 'Add a debt' }).click(), save: 'Save' },
  { name: 'income', path: '/money', tap: (p) => p.getByRole('button', { name: 'Add income', exact: true }).click(), save: 'Save' },
]

// An iPhone with the browser's bars showing, and the smallest phone people still use.
for (const size of [{ width: 390, height: 600 }, { width: 320, height: 460 }]) {
  for (const s of POPUPS) {
    test(`${s.name}, on a screen ${size.width} by ${size.height}`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phones only')
      await page.setViewportSize(size)
      await open(page, s.path)
      await s.tap(page)
      const box = page.locator('dialog[open]')
      await expect(box).toBeVisible()
      const b = (await box.boundingBox())!
      expect(b.height).toBeLessThanOrEqual(size.height * 0.75 + 1)
      const all = [box.getByRole('heading', { level: 2 }), box.getByRole('button', { name: 'Close' }), box.getByRole('button', { name: 'Cancel' }), box.getByRole('button', { name: s.save, exact: true })]
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/popup-${s.name.replace(' ', '-')}-${size.width}.png`, scale: 'css' })
      for (const x of all) await expect(x).toBeInViewport({ ratio: 0.99 })
      // Still there after scrolling to the end, and the last box isn't stuck behind the buttons.
      await box.locator('[data-sheet-body]').evaluate((el) => el.scrollTo(0, el.scrollHeight))
      for (const x of all) await expect(x).toBeInViewport({ ratio: 0.99 })
      const last = (await box.locator('[data-sheet-body] :is(input:not([type=radio]), select, textarea)').last().boundingBox())!
      const bar = (await box.locator('[data-sheet-actions]').boundingBox())!
      expect(last.y + last.height).toBeLessThanOrEqual(bar.y + 1)
      expect(Math.round(bar.y + bar.height)).toBe(Math.round(b.y + b.height))
      expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      // Out by the X, and out by tapping the page behind.
      await box.getByRole('button', { name: 'Close' }).click()
      await expect(box).toHaveCount(0)
      await s.tap(page)
      await expect(box).toBeVisible()
      await page.mouse.click(size.width / 2, 40)
      await expect(box).toHaveCount(0)
    })
  }
}

test('changing something has Cancel, and Remove is kept apart from it', async ({ page }) => {
  await open(page, '/agreements')
  await page.getByTestId('arrangements').getByRole('button', { name: /Phone plan/ }).first().click()
  const box = page.locator('dialog[open]')
  await expect(box.locator('[data-sheet-actions]').getByRole('button')).toHaveText(['Cancel', 'Save'])
  await expect(box.getByRole('button', { name: /Remove|Delete/ })).toHaveCount(1)
  await box.getByRole('button', { name: 'Cancel' }).click()
  await expect(box).toHaveCount(0)
  await expect(page.getByTestId('arrangements').getByText('Phone plan', { exact: true })).toBeVisible()
})

for (const width of [320, 390]) {
  test(`a small label keeps its word inside, ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page, '/agreements')
    const label = page.getByTestId('arrangements').getByText('Check', { exact: true })
    await expect(label).toBeVisible()
    expect(await label.evaluate((el) => {
      const words = document.createRange()
      words.selectNodeContents(el)
      return words.getBoundingClientRect().right - el.getBoundingClientRect().right
    })).toBeLessThanOrEqual(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  })
}
