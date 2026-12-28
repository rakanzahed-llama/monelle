import { expect, test } from '@playwright/test'

/** The address changes a moment before the page does, so wait for the page itself before tapping. */
async function at(page: import('@playwright/test').Page, url: RegExp, heading: string) {
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(heading)
  // Nobody taps Back again this fast: two taps within 0.4 seconds count as one.
  await page.waitForTimeout(450)
}
const ready = (page: import('@playwright/test').Page) => page.locator('html[data-ready]').waitFor({ state: 'attached' })

test('Back returns to the page she was just on, not always to More', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  await ready(page)
  const main = page.getByRole('main')
  const back = main.getByRole('link', { name: 'Back', exact: true })
  const tab = (name: string) => page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name, exact: true })

  // My month, then Goals, then a goal: Back retraces each step.
  await tab('My month').click()
  await at(page, /\/budget$/, 'My month')
  await tab('Goals').click()
  await at(page, /\/goals$/, 'Your goals')
  await main.getByRole('link', { name: /Summer camp/ }).first().click()
  await at(page, /\/goals\/.+/, 'Summer camp')
  await back.click()
  await at(page, /\/goals$/, 'Your goals')
  await back.click()
  await at(page, /\/budget$/, 'My month')
  await back.click()
  await expect(page).toHaveURL(/\/home$/)
  // Home is the start, so it has no Back.
  await expect(back).toHaveCount(0)
})

test('jumping to a letter in Money words doesn’t count as a page', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/learn')
  await ready(page)
  await page.getByRole('main').locator('a[href="/learn/glossary"]').click()
  await at(page, /glossary/, 'Money words, explained')
  await page.getByRole('link', { name: 'B', exact: true }).click()
  await page.getByRole('link', { name: 'D', exact: true }).click()
  await expect(page).toHaveURL(/letter-D/)
  await page.getByRole('link', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/\/learn$/)
})

test('opened from a reminder: Back still goes somewhere, and never in circles', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/plan')
  await ready(page)
  const back = page.getByRole('main').getByRole('link', { name: 'Back', exact: true })
  await back.click()
  await at(page, /\/more$/, 'More')
  await back.click()
  await expect(page).toHaveURL(/\/home$/)
})

test('every page but Home has a Back button', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  for (const path of ['/budget', '/ask', '/goals', '/goals/new', '/more', '/afford', '/week', '/bank', '/money', '/big-sum', '/child-support', '/agreements', '/plan', '/documents', '/path', '/learn', '/learn/glossary', '/credit', '/profile', '/privacy', '/terms']) {
    await page.goto(path)
    await expect(page.getByRole('main').getByRole('link', { name: 'Back', exact: true }), path).toBeVisible()
  }
})

test('What’s mine keeps what she owns apart from what she owes', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  await page.goto('/money')
  const owned = page.getByTestId('owned')
  const owed = page.getByTestId('owed')
  await expect(owned).toContainText('What you own')
  await expect(owned).toContainText('$10,700')
  await expect(owned).toContainText('Everyday checking')
  await expect(owned).not.toContainText('Credit card')
  await expect(owed).toContainText('What you owe')
  await expect(owed).toContainText('$3,500')
  await expect(owed).toContainText('Credit card')
  await expect(page.getByRole('main')).not.toContainText('−$')
})
