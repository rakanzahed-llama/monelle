import { expect, test } from '@playwright/test'

test('app shell renders', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Looking after the money on your own for the first time?')
  await expect(page.getByRole('link', { name: 'Get started' })).toBeVisible()
})

test('public pages describe Monelle for link previews; her own pages never do', async ({ page }) => {
  for (const path of ['/', '/signup', '/login']) {
    await page.goto(path)
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /after a separation, a divorce or the loss of a partner/)
    await expect(page.locator('meta[property="og:description"]')).toHaveCount(1)
  }
  await page.goto('/demo')
  await expect(page.getByTestId('home-greeting')).toBeVisible()
  await expect(page.locator('meta[name="description"], meta[property^="og:"]')).toHaveCount(0)
})
