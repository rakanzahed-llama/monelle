/** Starting fresh with no former partner and no income, then weekly pay and checking guessed days. A real account. */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
})
const FORMER = /former partner|separation|divorce/i
const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-fresh-${name}.png`, fullPage: true })
}

test.describe('starting fresh', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Ana' } })
    if (error) throw error
    userId = data.user.id
  })
  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('setup with no income, then weekly pay, then her real bill days', async ({ page }, info) => {
    test.setTimeout(90_000)
    const p = info.project.name
    const noFormer = async () => expect(await page.locator('body').innerText()).not.toMatch(FORMER)
    const next = () => page.getByRole('button', { name: 'Continue' }).click()
    const go = async (path: string) => {
      await page.goto(path)
      await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    }

    await go('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/onboarding$/)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi Ana. What’s brought you here?')
    await page.getByRole('radio', { name: /Starting fresh/ }).click()
    await next()
    await expect(page.getByRole('alert')).toHaveText('Choose Yes or No to continue.')
    await page.getByTestId('ask-partner').getByRole('radio', { name: 'No' }).click()
    await shot(page, '1-situation', p)
    await next()
    await page.getByRole('radio', { name: 'This is all new to me' }).click()
    await next()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do you have children?')
    await noFormer()
    await page.getByRole('radio', { name: 'No', exact: true }).click()
    await next()
    await page.getByLabel(/I don’t have money coming in right now/).check()
    await shot(page, '2-no-income', p)
    await next()
    await page.getByLabel('Rent or mortgage').fill('900')
    await page.getByLabel('Phone', { exact: true }).fill('40')
    await expect(page.getByLabel('Support I pay')).toHaveCount(0)
    // Insurance comes once a year: she types the whole bill and the date.
    await page.locator('#ob_insurance').fill('1200')
    await page.getByRole('button', { name: 'Insurance: Doesn’t come every month?' }).click()
    await expect(page.getByText('That’s $100 to put aside each month.')).toBeVisible()
    await page.getByLabel('Insurance: Next due').fill('2027-11-20')
    await shot(page, '2b-yearly-bill', p)
    await next()
    await page.getByLabel('Groceries').fill('260')
    await next()
    await next()
    await page.getByLabel('Account 1 balance').fill('2500')
    await next()
    // She owes on a card but isn't sure what she pays each month.
    await page.getByRole('button', { name: 'Add a debt' }).click()
    await page.getByLabel('Debt 1 name').fill('Store card')
    await page.getByLabel('Debt 1 balance').fill('400')
    await shot(page, '2c-debt', p)
    await next()
    await expect(page.getByText('saving can wait')).toBeVisible()
    await page.getByRole('button', { name: 'See my plan' }).click()
    await expect(page.getByTestId('start-no-income')).toContainText('$1,300')
    await expect(page.getByTestId('start-no-income')).toContainText('That covers about 1 month')
    await noFormer()
    await shot(page, '3-summary', p)
    await page.getByRole('button', { name: 'Go to my home' }).click()
    await expect(page).toHaveURL(/\/home$/)

    await expect(page.getByTestId('no-income')).toContainText('$1,300')
    await expect(page.getByTestId('spend-card')).toHaveCount(0)
    await expect(page.getByTestId('check-debts')).toBeVisible()
    await noFormer()
    await shot(page, '4-home', p)

    // Money starts coming in: $600 every week.
    await page.getByTestId('no-income').getByRole('link', { name: 'Open What’s mine' }).click()
    await noFormer()
    await page.getByRole('button', { name: 'Add income' }).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByLabel('Name').fill('Café job')
    await sheet.getByLabel('How often does it arrive?').selectOption('weekly')
    await expect(sheet.getByLabel('Amount each month')).toHaveCount(0)
    await sheet.getByLabel('Amount each time').fill('600')
    await shot(page, '5-weekly-pay', p)
    const saved = page.waitForResponse((r) => r.url().includes('/income_sources') && r.request().method() === 'POST')
    await sheet.getByRole('button', { name: 'Save' }).click()
    expect((await saved).ok()).toBe(true)
    await expect(page.getByText('$600 every week')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit Café job' })).toContainText('$2,600')

    // Home is back to spending money, and the guessed days can be checked in one go.
    await go('/home')
    await expect(page.getByTestId('spend-card')).toBeVisible()
    await go('/budget')
    await page.getByTestId('check-days').getByRole('button', { name: 'Check the days' }).click()
    await sheet.getByLabel('Rent or mortgage: which day is it due?').selectOption('5')
    await sheet.getByLabel('Phone: which day is it due?').selectOption('18')
    await sheet.getByLabel('Café job: your next pay day').fill('2027-01-08')
    await shot(page, '6-check-days', p)
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('check-days')).toHaveCount(0)
    await expect
      .poll(async () => (await admin.from('budget_categories').select('name, due_day, day_checked').eq('user_id', userId).eq('bucket', 'fixed').order('due_day')).data)
      .toEqual([
        { name: 'Rent or mortgage', due_day: 5, day_checked: true },
        { name: 'Phone', due_day: 18, day_checked: true },
        { name: 'Insurance', due_day: 20, day_checked: true },
      ])
    expect((await admin.from('budget_categories').select('monthly_limit, bill_amount, every_months, next_due_on').eq('user_id', userId).eq('name', 'Insurance').single()).data).toEqual({ monthly_limit: 100, bill_amount: 1200, every_months: 12, next_due_on: '2027-11-20' })
    expect((await admin.from('debts').select('minimum_payment, payment_checked').eq('user_id', userId).single()).data).toEqual({ minimum_payment: 0, payment_checked: false })
    await expect.poll(async () => (await admin.from('income_sources').select('amount, pay_amount, next_pay_on, day_checked').eq('user_id', userId).single()).data).toEqual({ amount: 2600, pay_amount: 600, next_pay_on: '2027-01-08', day_checked: true })

    for (const path of ['/more', '/money', '/path', '/credit', '/learn']) {
      await go(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await noFormer()
    }
  })
})
