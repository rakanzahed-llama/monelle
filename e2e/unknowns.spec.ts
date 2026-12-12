/** Things she isn't sure about yet: yearly bills, debt payments, old amounts and no income. The example household. */
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-unknown-${name}.png`, fullPage: true })
}
async function demo(page: Page) {
  await page.goto('/')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByRole('link', { name: 'See an example first' }).click()
  await expect(page).toHaveURL(/\/home$/)
  await expect(page.getByTestId('spend-card')).toBeVisible()
}
/** Moves without reloading, so the example keeps what the test changed. */
async function open(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}
const nextYear = new Date().getFullYear() + 1

test('a yearly bill is put aside for each month', async ({ page }, info) => {
  await demo(page)
  await open(page, '/budget')
  await page.getByRole('button', { name: 'See or change my plan' }).click()
  await page.getByRole('button', { name: 'Add a bill' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Name').fill('Car tax')
  await sheet.getByLabel('How often does it come?').selectOption({ label: 'Once a year' })
  await expect(sheet.getByLabel('Which day is it due?')).toHaveCount(0)
  await sheet.getByLabel('How much is it each time?').fill('240')
  await sheet.getByLabel('When is it next due?').fill(`${nextYear}-11-20`)
  await shot(page, '1-yearly-form', info.project.name)
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Put $20 aside each month. The bill is $240 a year.')).toBeVisible()
  await shot(page, '2-yearly-row', info.project.name)
})

test('a debt with no payment filled in says spending money may be too high', async ({ page }, info) => {
  await demo(page)
  await open(page, '/money')
  await page.getByRole('button', { name: 'Edit Credit card' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Minimum payment each month').fill('')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Monthly payment not checked')).toBeVisible()
  await open(page, '/home')
  await expect(page.getByTestId('check-debts')).toContainText('may look higher than it really is')
  await shot(page, '3-debt-home', info.project.name)
  await page.getByTestId('check-debts').getByRole('button', { name: 'Add what I pay' }).click()
  await sheet.getByLabel('Credit card').fill('55')
  await shot(page, '4-debt-form', info.project.name)
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('check-debts')).toHaveCount(0)
})

test('old amounts show their age and are easy to check', async ({ page }, info) => {
  await page.clock.install()
  await demo(page)
  await page.clock.setSystemTime(Date.now() + 70 * 864e5)
  await open(page, '/money')
  const card = page.getByTestId('check-balances')
  await expect(card).toContainText('Are these amounts still right?')
  await shot(page, '5-old-balances', info.project.name)
  await card.getByRole('button', { name: 'Check the amounts' }).click()
  await shot(page, '6-old-form', info.project.name)
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(card).toHaveCount(0)
})

test('with no income, Can I afford it? talks about her own money', async ({ page }, info) => {
  await demo(page)
  await open(page, '/money')
  for (const name of [/^Edit Salary/, /^Edit Child support/]) {
    await page.getByRole('button', { name }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByRole('button', { name })).toHaveCount(0)
  }
  await open(page, '/home')
  await expect(page.getByTestId('no-income')).toBeVisible()
  await open(page, '/afford')
  await page.getByLabel('How much?').fill('60')
  await expect(page.getByText('No money is coming in right now')).toBeVisible()
  await expect(page.getByText('Your own money', { exact: true })).toBeVisible()
  await expect(page.locator('main')).not.toContainText('−$')
  await expect(page.locator('main')).not.toContainText('Safety cushion')
  await shot(page, '7-no-income-afford', info.project.name)
  await open(page, '/week')
  await expect(page.getByText(/in your own accounts/)).toBeVisible()
  await shot(page, '8-no-income-week', info.project.name)
})
