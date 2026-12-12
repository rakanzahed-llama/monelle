import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const SHOTS = process.env.MONA_SHOTS

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

async function openPage(page: Page, mobile: boolean, name: string) {
  if (mobile && !['Home', 'My month', 'Ask Monelle', 'Goals'].includes(name)) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^More/ }).click()
    await page.getByTestId('more').getByRole('link', { name, exact: true }).click()
    return
  }
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
}

/** Ticks a checklist box and waits for the tick (React shows it on the next frame). */
async function tick(page: Page, label: string, on: boolean) {
  const box = page.getByLabel(label)
  await box.click()
  if (on) await expect(box).toBeChecked()
  else await expect(box).not.toBeChecked()
}

test.describe('demo mode', () => {
  test('looks around Sarah’s example household without saving anything', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile'
    // Nothing in demo mode may write to the database.
    const writes: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith(URL) && r.method() !== 'GET' && r.method() !== 'HEAD' && r.method() !== 'OPTIONS') writes.push(`${r.method()} ${r.url()}`)
    })

    await page.goto('/')
    await ready(page)
    await page.getByRole('link', { name: 'See an example first' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await expect(page.getByTestId('home-greeting')).toContainText('Sarah')
    await expect(page.getByRole('note')).toContainText('example data')
    await ready(page)
    const left = page.getByTestId('left-month')
    const before = await left.innerText()
    // Sarah is steady (seen already) and growing: 3 months inside her plan.
    await expect(page.getByTestId('progress-card')).toContainText('Your next step')
    await expect(page.getByTestId('progress-card')).toContainText('Build your full safety cushion')
    await expect(page.getByTestId('progress-card')).toContainText('1 of 3 steps done')
    await expect(page.getByTestId('steady-screen')).toHaveCount(0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-demo-home.png`, fullPage: true })
    await noSideScroll(page)

    // Changes work, in memory.
    await page.getByRole('button', { name: 'I spent something' }).first().click()
    await page.getByLabel('How much?').fill('10')
    await page.getByRole('radio', { name: 'Dining out' }).check()
    await page.getByRole('button', { name: 'Add it' }).click()
    await expect(left).not.toHaveText(before)

    // Ask Monelle answers from the example, with a card for spending.
    await openPage(page, mobile, 'Ask Monelle')
    await page.getByRole('button', { name: 'How much can I spend this week?' }).click()
    await expect(page.getByText('Example answer').first()).toBeVisible()
    await page.getByLabel('Message Monelle').fill('I spent $20 on lunch')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByTestId('confirm-card')
    await expect(card).toContainText('Dining out')
    await card.getByRole('button', { name: 'Confirm' }).click()
    await expect(card).toContainText('Confirmed')

    // Goals: streaks, a new goal's first stop, and the safety cushion.
    await openPage(page, mobile, 'Goals')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your goals')
    await expect(page.getByRole('link', { name: /Summer camp/ })).toContainText('4 weeks in a row')
    await expect(page.getByRole('link', { name: /Weekend by the sea/ })).toContainText('Just started')
    await expect(page.getByRole('link', { name: /Weekend by the sea/ })).toContainText('First stop: $100')
    await expect(page.getByRole('link', { name: 'Safety cushion' })).toContainText('$4,500 · 2 months of bills')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-demo-goals.png`, fullPage: true })
    await noSideScroll(page)
    await page.getByRole('link', { name: /Summer camp/ }).click()
    await expect(page.getByRole('heading', { name: 'Get there sooner' })).toBeVisible()
    await expect(page.getByText('Add your Sunday leftovers')).toBeVisible()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-demo-goal.png`, fullPage: true })
    await noSideScroll(page)
    await page.getByRole('button', { name: 'I put money aside' }).click()
    await page.getByLabel('How much?').fill('25')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('link', { name: 'Back to goals' })).toBeVisible()
    await expect(page.getByText('$325')).toBeVisible()
    await page.getByRole('link', { name: 'Back to goals' }).click()
    await page.getByRole('link', { name: 'Add a goal' }).click()
    await page.getByRole('radio', { name: 'A home of my own' }).check()
    await page.getByLabel('Name it in your own words').fill('A deposit')
    await page.getByRole('button', { name: 'Continue' }).click()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-demo-goal-plan.png`, fullPage: true })
    await noSideScroll(page)
    await page.getByRole('button', { name: 'Start my goal' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('A deposit')

    // Checklist, Learn and Profile.
    await openPage(page, mobile, 'Your next steps and to-do list')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your path')
    await expect(page.getByRole('region', { name: 'Stage 1: Cover the basics' })).toContainText('Done')
    const growing = page.getByRole('region', { name: 'Stage 2: Save for what’s next' })
    await expect(growing).toContainText('You’re here')
    await expect(growing).toContainText('$4,500 of $6,150.')
    await expect(page.getByText('Next: write down every bill and its due date. One step at a time is enough.')).toBeVisible()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-demo-path.png`, fullPage: true })
    // Only the group with her next task is open; the others fold away.
    const separate = page.locator('summary', { hasText: 'Separate your money' })
    await expect(separate).toContainText('1 of 6')
    await expect(page.getByLabel('Have your pay or benefits go to your own account')).toBeHidden()
    await separate.click()
    await tick(page, 'Have your pay or benefits go to your own account', true)
    await expect(separate).toContainText('2 of 6')
    await noSideScroll(page)
    await openPage(page, mobile, 'Learn')
    await page.getByRole('link', { name: /^Your first budget on your own/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first budget on your own')
    await expect(page.getByText(/Here is the whole method/)).toBeVisible()
    await noSideScroll(page)
    await page.getByRole('link', { name: /Bills that stay the same, and costs that change/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bills that stay the same, and costs that change')
    await openPage(page, mobile, 'Your details and downloads')
    await expect(page.getByText('Example household')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete my data' })).toHaveCount(0)
    await noSideScroll(page)

    expect(writes).toEqual([])

    // Leaving the example goes back to the start; the app needs an account again.
    if (mobile) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^More/ }).click()
    await page.getByRole('button', { name: 'Leave example' }).click()
    await expect(page).toHaveURL(/localhost:3100\/$/)
    await expect(page.getByRole('heading', { name: 'Looking after the money on your own for the first time?' })).toBeVisible()
    await ready(page)
    await page.goto('/home')
    await expect(page).toHaveURL(/\/login$/)
  })
})

test.describe('checklist, profile and delete my data', () => {
  test.describe.configure({ mode: 'serial' })
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Dana' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    const answers = Answers.parse({
      firstName: 'Dana',
      situation: 'widowed',
      involvement: 'me',
      sharesChildCosts: false,
      childSharePct: 50,
      pay: 3000,
      support: null,
      rent: 1000,
      utilities: 0,
      insurance: 0,
      phone: 0,
      groceries: 400,
      transport: 100,
      accounts: [],
      debts: [],
      emergencyMonthly: 100,
      goal: null,
    })
    const r = await db.rpc('complete_onboarding', onboardingRows(answers))
    if (r.error) throw r.error
    await db.from('transactions').insert({ category_id: (await db.from('budget_categories').select('id').eq('name', 'Groceries').single()).data!.id, amount: 12.5, spent_on: new Date().toISOString().slice(0, 10), note: '=SUM(A1)' })
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId).catch(() => undefined)
  })

  async function signIn(page: Page) {
    await page.goto('/login')
    await ready(page)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()
  }

  test('checklist progress is saved to her account', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/checklist')
    await ready(page)
    await expect(page.getByText(/Start with First calls to make/)).toBeVisible()
    const separate = page.locator('summary', { hasText: 'Put things in your name' })
    await expect(separate).toContainText('0 of 5')
    await separate.click() // folded: First calls to make is open
    await tick(page, 'Open a bank account in your name only', true)
    await expect(separate).toContainText('1 of 5')
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
    await expect.poll(async () => (await admin.from('checklist_progress').select('task_key').eq('user_id', userId)).data).toEqual([{ task_key: 't1' }])
    await page.reload()
    await expect(separate).toContainText('1 of 5')
    await separate.click() // folded: First calls to make is open
    await tick(page, 'Open a bank account in your name only', false)
    await expect(separate).toContainText('0 of 5')
  })

  test('profile: edit details and export', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    await expect(page.getByText(email)).toBeVisible()
    await expect(page.getByText('Widowed')).toBeVisible()
    await page.getByRole('button', { name: 'Edit' }).first().click()
    await page.getByLabel('First name').fill('Dee')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Dee' })).toBeVisible()

    const csv = page.waitForEvent('download')
    await page.getByRole('button', { name: 'My spending (spreadsheet)' }).click()
    const file = await csv
    expect(file.suggestedFilename()).toMatch(/^my-spending-\d{4}-\d{2}-\d{2}\.csv$/)
    const text = readFileSync((await file.path())!, 'utf8')
    expect(text.split('\r\n')[0]).toBe('date,category,bucket,amount,note,source')
    expect(text).toContain(",Groceries,variable,12.5,'=SUM(A1),Added by you")

    const json = page.waitForEvent('download')
    await page.getByRole('button', { name: 'download everything as a technical file' }).click()
    const all = JSON.parse(readFileSync((await (await json).path())!, 'utf8'))
    expect(all.profile.first_name).toBe('Dee')
    expect(all.transactions).toHaveLength(1)
    expect(all.categories.length).toBeGreaterThan(3)
  })

  test('your path: steps from her data, and “You’re steady” shown once', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    const card = page.getByTestId('progress-card')
    await expect(card).toContainText('Open a bank account in your own name')
    await expect(card).toContainText('1 of 5 steps done')
    await card.click()
    await expect(page).toHaveURL(/\/path$/)
    const steady = page.getByRole('region', { name: 'Stage 1: Cover the basics' })
    await expect(steady.getByText('A bank account in your own name, next step')).toBeVisible()
    await expect(steady.getByRole('link', { name: 'Show me' })).toHaveAttribute('href', '/money')
    await expect(page.getByText('Opens when the basics are covered')).toBeVisible()

    // Her own accounts (one month of bills is 1,500), no debts, and the credit report checked.
    const accounts = await admin.from('financial_accounts').insert([
      { user_id: userId, name: 'Everyday', account_type: 'checking', balance: 900, owner: 'mine' },
      { user_id: userId, name: 'Savings', account_type: 'savings', balance: 1600, owner: 'mine' },
    ])
    expect(accounts.error).toBeNull()
    await page.goto('/money')
    await ready(page)
    await page.getByRole('switch', { name: /I don’t have any debts/ }).check()
    await expect(page.getByRole('status')).toContainText('Noted: no debts')
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
    await page.goto('/path')
    await ready(page)
    await expect(page.getByRole('region', { name: 'Stage 1: Cover the basics' }).getByText('Check your credit report, next step')).toBeVisible()
    expect((await admin.from('checklist_progress').insert({ user_id: userId, task_key: 'u4' })).error).toBeNull()

    await page.goto('/home')
    const screen = page.getByTestId('steady-screen')
    await expect(screen.getByRole('heading', { name: 'The basics are covered.' })).toBeVisible()
    await expect(screen.getByRole('link', { name: 'Choose a goal' })).toHaveAttribute('href', '/goals/new')
    await screen.getByRole('button', { name: 'Maybe later' }).click()
    await expect(screen).toHaveCount(0)
    await expect.poll(async () => (await admin.from('profiles').select('steady_seen_at').eq('user_id', userId).single()).data?.steady_seen_at ?? null).not.toBeNull()
    await page.reload()
    await expect(card).toContainText('Your next step')
    await expect(page.getByTestId('steady-screen')).toHaveCount(0)
  })

  test('delete my data really deletes everything', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Deletes the account')
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    await page.getByRole('button', { name: 'Delete my data' }).click()
    const go = page.getByRole('button', { name: 'Delete everything' })
    await expect(go).toBeDisabled()
    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await go.click()
    await expect(page).toHaveURL(/localhost:3100\/$/)

    const gone = await admin.auth.admin.getUserById(userId)
    expect(gone.data.user).toBeNull()
    for (const t of ['profiles', 'income_sources', 'budget_categories', 'transactions', 'savings_goals', 'checklist_progress', 'chat_threads', 'ai_usage', 'arrangements', 'arrangement_payments', 'support_receipts', 'plus_redemptions', 'goal_contributions'] as const) {
      const { count } = await admin.from(t).select('*', { count: 'exact', head: true }).eq('user_id', userId)
      expect(count, t).toBe(0)
    }
    const left = await page.evaluate(() => ({ local: localStorage.length, cookies: document.cookie.split(';').filter((c) => c.trim().startsWith('sb-')).length }))
    expect(left).toEqual({ local: 0, cookies: 0 })
    await page.goto('/home')
    await expect(page).toHaveURL(/\/login$/)
    userId = ''
  })
})
