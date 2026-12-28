/** Someone widowed is never asked about, or shown, a former partner. A real account, from setup on. */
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
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-widowed-${name}.png`, fullPage: true })
}

test.describe('widowed', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Anna' } })
    if (error) throw error
    userId = data.user.id
  })
  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('setup, More, What’s mine, to-dos, credit check and Learn fit her', async ({ page }, info) => {
    test.setTimeout(90_000)
    const p = info.project.name
    const main = page.getByRole('main')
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

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi Anna. What’s brought you here?')
    await page.getByRole('radio', { name: 'Widowed' }).click()
    await next()
    await page.getByRole('radio', { name: 'Mostly my partner' }).click()
    await next()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do you have children?')
    await noFormer()
    // Her children are adults: no childcare, school costs or child support from here on.
    await page.getByRole('radio', { name: /they’re grown up/ }).click()
    await shot(page, '1-children', p)
    await next()
    await page.getByLabel('Your pay, pension or benefits each month').fill('2400')
    await noFormer()
    await shot(page, '2-income', p)
    await next()
    await page.getByLabel('Rent or mortgage').fill('900')
    await noFormer()
    await next()
    await page.getByLabel('Groceries').fill('400')
    await next()
    await next()
    await page.getByLabel('Account 1 balance').fill('2200')
    await page.getByRole('button', { name: 'Joint, in both names' }).click()
    await noFormer()
    await next()
    await page.getByRole('button', { name: 'Add a debt' }).click()
    await expect(page.getByLabel('Debt 1 owner').locator('option')).toHaveText(['Mine', 'Joint (shared)'])
    await page.getByRole('button', { name: 'Remove debt 1' }).click()
    await next()
    await page.getByRole('button', { name: 'See my plan' }).click()
    await noFormer()
    await expect(page.getByText(/support payment/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Go to my home' }).click()
    await expect(page).toHaveURL(/\/home$/)

    await go('/more')
    await expect(page.getByTestId('more').getByRole('link', { name: 'What’s mine' })).toBeVisible()
    await noFormer()
    await expect(main.getByRole('link', { name: /support/i })).toHaveCount(0)
    await shot(page, '3-more', p)

    await go('/money')
    await expect(page.getByTestId('joint')).toContainText('ask the bank or company what happens now')
    await noFormer()
    await shot(page, '4-mine', p)

    await go('/path')
    await expect(page.getByRole('heading', { name: 'Things to sort' })).toBeVisible()
    const calls = main.locator('details', { hasText: 'First calls to make' })
    await expect(calls.getByText(/death certificate/)).toBeVisible()
    await noFormer()
    const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/checklist_progress') && r.request().method() === 'POST')
    await calls.getByRole('checkbox').first().click()
    expect((await saved).ok()).toBe(true)
    await shot(page, '5-todo', p)
    await page.reload()
    await expect(calls.getByText('1 of 6')).toBeVisible()

    await go('/credit')
    await expect(page.getByText('Look for your partner’s name')).toBeVisible()
    await noFormer()

    await go('/learn')
    await expect(page.getByText('Documents to gather')).toBeVisible()
    for (const t of ['Tracking support payments', 'Splitting child costs fairly', 'Shared debts']) await expect(page.getByText(t)).toHaveCount(0)
    await noFormer()
    await shot(page, '6-learn', p)

    await go('/goals/new')
    await expect(page.getByText('A home of my own')).toBeVisible()
    await expect(page.getByText('For my kids')).toHaveCount(0)
  })
})
