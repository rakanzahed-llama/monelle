import { expect, test } from '@playwright/test'

test('money words: find a word, read it in plain language, and follow it to a lesson', async ({ page }, info) => {
  await page.goto('/')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByRole('link', { name: 'See an example first' }).click()
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/learn')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByRole('link', { name: /Words explained/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Money words, explained')

  await page.getByLabel('Search money words').fill('equity')
  const first = page.getByTestId('glossary-term').first()
  await expect(first).toContainText('$80,000 of equity')
  await page.getByLabel('Search money words').fill('alimony')
  await expect(page.getByTestId('glossary-term').first()).toContainText('Spousal support')
  await page.getByLabel('Search money words').fill('compound')
  await expect(page.getByTestId('glossary-term').first()).toContainText('$1,102.50')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  if (process.env.MONA_SHOTS) await page.screenshot({ path: `${process.env.MONA_SHOTS}/${info.project.name}-glossary.png` })
  await page.getByTestId('glossary-term').first().getByRole('link', { name: /Read more/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paying off cards and loans that cost the most')

  // A word can be linked to directly.
  await page.goto('/learn/glossary#liability')
  await expect(page.locator('#liability')).toBeInViewport()
  // However far down she reads, Back and search stay in reach, and the word isn't hidden under them.
  await expect(page.getByRole('link', { name: 'All lessons' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByLabel('Search money words')).toBeInViewport({ ratio: 1 })
  const header = (await page.getByTestId('glossary-header').boundingBox())!
  expect((await page.locator('#liability').boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1)
  await page.getByRole('link', { name: 'All lessons' }).click()
  await expect(page).toHaveURL(/\/learn$/)
})
