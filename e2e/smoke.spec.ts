import { expect, test } from '@playwright/test'

test('app shell renders', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Looking after the money on your own for the first time?')
  await expect(page.getByRole('link', { name: 'Get started' })).toBeVisible()
})
