import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
})

const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, 'page should not scroll sideways').toBeLessThanOrEqual(0)
}

async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true })
}

test.describe.configure({ mode: 'serial' })

test.describe('onboarding and core pages', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Sarah' } })
    if (error) throw error
    userId = data.user.id
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('a new user is guided through onboarding to her plan', async ({ page }, info) => {
    const p = info.project.name
    await go(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/onboarding$/)

    const next = () => page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi Sarah. What’s brought you here?')
    await next()
    await expect(page.getByRole('alert')).toHaveText('Choose one to continue.')
    await page.getByRole('radio', { name: /Separated/ }).click()
    await shot(page, '01-situation', p)
    await noSideScroll(page)
    await next()

    await page.getByRole('radio', { name: 'Mostly my partner' }).click()
    await next()
    await expect(page.getByRole('radio', { name: /they’re grown up/ })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Yes, but we don’t share their costs' })).toBeVisible()
    await page.getByRole('radio', { name: /we share their costs/ }).click()
    await shot(page, '03-children', p)
    await next()

    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('alert')).toContainText('I don’t have money coming in right now')
    await page.getByLabel('Your pay, pension or benefits each month').fill('2400')
    await page.getByLabel('Which day does it arrive?').selectOption('1')
    await page.getByLabel('My former partner pays me child or spousal support').check()
    await page.getByLabel('Support each month').fill('600')
    await page.getByLabel('Which day does support usually arrive?').selectOption('5')
    await shot(page, '04-income', p)
    await next()

    await page.getByLabel('Rent or mortgage').fill('900')
    await page.getByLabel('Utilities').fill('140')
    await page.getByLabel('Insurance').fill('120')
    await page.getByLabel('Phone', { exact: true }).fill('80')
    // Only Rent's day is known. The rest stay "Not sure yet".
    await page.getByLabel('Rent or mortgage: due on the').selectOption('1')
    await shot(page, '05-bills', p)
    await noSideScroll(page)
    await next()
    await page.getByLabel('Groceries').fill('450')
    await page.getByLabel('Transport').fill('200')
    await next()
    // "Anything else you pay for?" is optional: Sarah leaves it empty.
    await expect(page.getByRole('heading', { name: 'Anything else you pay for?' })).toBeVisible()
    await shot(page, '07-other', p)
    await next()

    await page.getByLabel('Account 1 balance').fill('2200')
    await page.getByRole('button', { name: 'Add an account' }).click()
    await page.getByLabel('Account 2 name').fill('Emergency savings')
    await page.getByLabel('Account 2 balance').fill('4500')
    await page.getByRole('button', { name: 'Add an account' }).click()
    await page.getByLabel('Account 3 name').fill('Joint savings')
    await page.getByLabel('Account 3 balance').fill('4000')
    await page.getByRole('button', { name: 'Joint' }).nth(2).click()
    await shot(page, '07-accounts', p)
    await noSideScroll(page)
    await next()

    for (const [i, [name, bal, min, owner]] of [
      ['Credit card', '1500', '40', 'mine'],
      ['Car loan', '2000', '120', 'mine'],
      ['Joint credit card', '1200', '35', 'joint'],
    ].entries()) {
      await page.getByRole('button', { name: 'Add a debt' }).click()
      await page.getByLabel(`Debt ${i + 1} name`).fill(name!)
      await page.getByLabel(`Debt ${i + 1} balance`).fill(bal!)
      await page.getByLabel(`Debt ${i + 1} minimum payment`).fill(min!)
      await page.getByLabel(`Debt ${i + 1} owner`).selectOption(owner!)
    }
    await shot(page, '08-debts', p)
    await noSideScroll(page)
    await next()

    // Step 9: the safety cushion is a monthly amount; the target is set for her.
    await expect(page.getByText('A monthly amount, not the total. Over time, aim for $6,150: enough for 3 months of bills, groceries and transport. You can change it later on Goals.')).toBeVisible()
    await page.getByLabel('How much can you put in your safety cushion each month?').fill('150')
    // What it costs is only asked once she has named something, and a named goal is never dropped without a word.
    await expect(page.getByLabel('How much will it cost?')).toHaveCount(0)
    await page.getByLabel('Something else to save for (optional)').fill('Kids summer camp')
    await page.getByRole('button', { name: 'See my plan' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'How much will “Kids summer camp” cost?' })).toBeVisible()
    await page.getByLabel('How much will it cost?').fill('1200')
    await page.getByLabel('How much can you save for it each month?').fill('100')
    await expect(page.getByText(/That leaves \$700 a month of spending money, about \$161\.54 a week/)).toBeVisible()
    await expect(page.getByText(/safety cushion in about 11 months/)).toBeVisible()

    // Live preview of a shortfall.
    await page.getByLabel('How much can you put in your safety cushion each month?').fill('1000')
    await expect(page.getByText('Your plan is $150 short each month.')).toBeVisible()
    await page.getByLabel('How much can you put in your safety cushion each month?').fill('150')
    await shot(page, '09-goals', p)
    await noSideScroll(page)
    await page.getByRole('button', { name: 'See my plan' }).click()

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Here’s your starting point, Sarah')
    await shot(page, '10-summary', p)
    await page.getByRole('button', { name: 'Go to my home' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await expect(page.getByTestId('home-greeting')).toContainText('Sarah')
  })

  test('home shows her numbers and Add spending updates them straight away', async ({ page }, info) => {
    const p = info.project.name
    await signIn(page, email, password)
    // What's left this month, under this week's number.
    const left = page.getByTestId('left-month')
    await expect(left).toHaveText('$700')
    await expect(page.getByTestId('left-week')).toBeVisible()
    await shot(page, 'home', p)
    await noSideScroll(page)

    await page.getByRole('button', { name: 'I spent something' }).first().click()
    await page.getByLabel('How much?').fill('45')
    await page.getByRole('radio', { name: 'Dining out' }).check()
    await expect(page.getByTestId('spend-effect')).toContainText('$655')
    await page.getByLabel('Where? (optional)').fill('Pizza night')
    await page.getByRole('button', { name: 'Add it' }).click()
    await expect(page.getByRole('status')).toContainText('Added $45 for Dining out')
    await expect(left).toHaveText('$655')

    // Undo puts it back.
    const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/transactions') && r.request().method() === 'DELETE')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(left).toHaveText('$700')
    expect((await saved).ok()).toBe(true)
    await page.reload()
    await expect(left).toHaveText('$700')
    await go(page, '/budget')
    await expect(page.getByTestId('recent-spending')).toBeVisible()
    await expect(page.getByText('Pizza night')).toHaveCount(0)
  })

  test('every core page fits a phone screen and has Add spending where it should', async ({ page }, info) => {
    const p = info.project.name
    await signIn(page, email, password)
    const pages: [string, string, boolean][] = [
      ['/budget', 'My month', true],
      ['/afford', 'Can I afford it?', false],
      ['/goals', 'Your goals', false],
      ['/money', 'What’s mine', true],
    ]
    for (const [path, h1, hasAdd] of pages) {
      await go(page, path)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1)
      await expect(page.getByText('Loading your numbers…')).toHaveCount(0)
      if (hasAdd) await expect(page.getByRole('button', { name: 'I spent something' }).first()).toBeVisible()
      await noSideScroll(page)
      await shot(page, path.slice(1), p)
    }

    // Budget: the formula in words, and each category's budget changed with Edit budget.
    await go(page, '/budget')
    await expect(page.getByText('$3,000 − $2,050 − $250 =')).toBeVisible()
    await page.getByRole('button', { name: 'See or change my plan' }).click()
    // Spending money starts as one total: no amounts she didn't choose.
    const money = page.locator('#plan-flexible')
    await expect(money).toContainText('$0 of $700')
    await expect(money.getByText('On track')).toHaveCount(0)
    await expect(money.getByText(/of your \$/)).toHaveCount(0)

    // She can split it, or only part of it, but never more than she has.
    await money.getByRole('button', { name: 'Split my spending money' }).click()
    const split = page.getByRole('dialog', { name: 'Split my spending money' })
    await split.getByLabel('Dining out').fill('800')
    await expect(split.getByTestId('split-left')).toContainText('That’s $100 too much.')
    await split.getByRole('button', { name: 'Save' }).click()
    await expect(split.getByRole('alert')).toContainText('That’s $100 more than you have.')
    await split.getByLabel('Dining out').fill('175')
    await split.getByLabel('Clothing').fill('25')
    await expect(split.getByTestId('split-left')).toContainText('$500 left to split.')
    await split.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('status')).toContainText('Your split is saved')
    await expect(money).toContainText('$0 spent of your $175 budget')
    await expect(page.getByTestId('split-note')).toContainText('$500 isn’t split. It’s still yours to spend.')
    await expect(money.getByText('On track')).toHaveCount(2)

    const setBudget = async (amount: string) => {
      await page.getByRole('button', { name: 'Edit budget for Dining out' }).click()
      await expect(page.getByRole('heading', { name: 'Budget for Dining out' })).toBeVisible()
      await page.getByLabel('Your budget each month').fill(amount)
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('status')).toContainText(`Dining out budget set to $${amount}`)
    }
    await setBudget('700')
    await expect(page.getByText(/more than the \$700 available/)).toBeVisible()
    await setBudget('175')
    await expect(page.getByText(/more than the \$700 available/)).toHaveCount(0)

    // And go back to one total, which is saved.
    await money.getByRole('button', { name: 'Change my split' }).click()
    await split.getByRole('button', { name: 'Clear all amounts' }).click()
    await expect(page.getByRole('status')).toContainText('Back to one total')
    await expect(page.locator('html[data-saving]')).toHaveCount(0)
    await page.reload()
    await page.getByRole('button', { name: 'See or change my plan' }).click()
    await expect(page.getByTestId('split-note')).toContainText('Want to split it up?')

    // Afford: a verdict with before and after.
    await go(page, '/afford')
    await page.getByRole('button', { name: '$60' }).click()
    await page.getByRole('radio', { name: 'Dining out' }).check()
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/Yes, you can|this week’s share/)
    await page.getByLabel('How much?').fill('900')
    await expect(page.getByRole('heading', { name: 'This would dip into savings' })).toBeVisible()
    await shot(page, 'afford-dip', p)

    // Goals: the safety cushion target is automatic.
    await go(page, '/goals/cushion')
    await expect(page.getByText('3 × $2,050')).toBeVisible()

    // What's mine: joint kept apart; editing a debt minimum updates the fixed bill.
    await go(page, '/money')
    await expect(page.getByText('Not counted in your $3,200.')).toBeVisible()
    await page.getByRole('button', { name: /^Edit Credit card,/ }).click()
    await page.getByLabel('Minimum payment each month').fill('60')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/Pay at least \$60 a month/)).toBeVisible()
    await page.getByRole('link', { name: 'My month', exact: true }).click()
    await expect(page.getByText('$3,000 − $2,070 − $250 =')).toBeVisible()
    // Still right after a full reload, so it was saved.
    // (Pages open faster than a save takes, so let the save finish first.)
    await expect(page.locator('html[data-saving]')).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('$3,000 − $2,070 − $250 =')).toBeVisible()
  })

  test('her answer about children is saved, and she can change it', async ({ page }) => {
    await signIn(page, email, password)
    // Setup said "Yes, and we share their costs".
    await go(page, '/profile')
    await expect(page.getByText(/· Has children/)).toBeVisible()
    const setKids = async (answer: 'yes' | 'no') => {
      await page.getByRole('button', { name: 'Edit' }).first().click()
      await page.getByLabel('Do you have children?').selectOption(answer)
      const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/profiles') && r.request().method() === 'PATCH')
      await page.getByRole('button', { name: 'Save' }).click()
      expect((await saved).ok()).toBe(true)
    }
    await setKids('no')
    await page.reload()
    await expect(page.getByText(/· No children/)).toBeVisible()
    await go(page, '/agreements')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agreements')
    await expect(page.getByTestId('kids-to-add')).toHaveCount(0)
    await go(page, '/profile')
    await setKids('yes')
    await page.reload()
    await expect(page.getByText(/· Has children/)).toBeVisible()
  })
})

async function signIn(page: Page, email: string, password: string) {
  await go(page, '/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/home$/)
  // Wait for Home itself: leaving while it's still opening can send the test back to it.
  await expect(page.getByTestId('home-greeting')).toBeVisible()
}

/** Opens a page and waits until the app has loaded, so typing isn't lost. */
async function go(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}
