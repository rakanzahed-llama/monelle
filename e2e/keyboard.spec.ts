/** On phones, pop-ups open without the keyboard: it appears only when she taps a box. */
import { expect, test, type Page } from '@playwright/test'

const typingIn = (page: Page) => page.evaluate(() => !!document.activeElement?.matches('input, select, textarea'))

async function check(page: Page, isMobile: boolean) {
  const box = page.locator('dialog[open]')
  await expect(box).toBeVisible()
  if (isMobile) {
    await page.waitForTimeout(300)
    expect(await typingIn(page)).toBe(false)
    // Still inside the pop-up, so screen readers read it and not the page behind.
    expect(await page.evaluate(() => !!document.activeElement?.closest('dialog[open]'))).toBe(true)
    await expect(box.locator('[inert]')).toHaveCount(0)
  }
  // Tapping a box still works.
  const field = box.locator('input:not([type=checkbox]):not([type=radio])').first()
  await field.click()
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
}

async function open(page: Page, path: string) {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/home$/)
  if (path !== '/home') await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

test.describe('the keyboard waits for a tap', () => {
  test('phones are recognised as touch screens', async ({ page, isMobile }) => {
    await open(page, '/home')
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(isMobile)
  })

  test('I spent something', async ({ page, isMobile }) => {
    await open(page, '/home')
    await page.getByRole('button', { name: 'I spent something' }).first().click()
    await check(page, isMobile)
  })

  test('a budget or bill', async ({ page, isMobile }) => {
    await open(page, '/budget')
    await page.getByRole('button', { name: 'See or change my plan' }).click()
    await page.getByRole('button', { name: 'Edit budget for Dining out' }).click()
    await check(page, isMobile)
  })

  test('income', async ({ page, isMobile }) => {
    await open(page, '/money')
    await page.getByRole('main').getByRole('button', { name: /^(Edit )?(Salary|Pay|Job|Main job|Child support)/ }).first().click()
    await expect(page.getByRole('dialog', { name: 'Edit income' })).toBeVisible()
    await check(page, isMobile)
  })

  test('something she owns', async ({ page, isMobile }) => {
    await open(page, '/money')
    await page.getByTestId('owned').getByRole('button', { name: /Everyday checking/ }).click()
    await check(page, isMobile)
  })

  test('a goal', async ({ page, isMobile }) => {
    await open(page, '/goals')
    await page.getByRole('main').getByRole('link', { name: /Summer camp/ }).first().click()
    await page.getByRole('button', { name: 'Change', exact: true }).click()
    await check(page, isMobile)
  })
})
