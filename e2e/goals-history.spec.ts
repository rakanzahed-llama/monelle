import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'
import { readyBy } from '../src/lib/finance'
import { monthLabel } from '../src/lib/goals'
import { todayIso } from '../src/lib/dates'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const SHOTS = process.env.MONA_SHOTS

test.describe.configure({ mode: 'serial' })

test.describe('emergency fund target and Ask Monelle history', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Eve' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    // Essentials 2,800 -> automatic target 8,400.
    const answers = Answers.parse({
      firstName: 'Eve',
      situation: 'divorced',
      involvement: 'shared',
      sharesChildCosts: false,
      hasChildren: true,
      childSharePct: 50,
      pay: 4000,
      support: null,
      rent: 2000,
      utilities: 200,
      insurance: 0,
      phone: 0,
      groceries: 450,
      transport: 150,
      accounts: [{ name: 'Savings', type: 'savings', balance: 1000, owner: 'mine' }],
      debts: [],
      emergencyMonthly: 200,
      goal: null,
    })
    const r = await db.rpc('complete_onboarding', onboardingRows(answers))
    if (r.error) throw r.error
    // Two saved conversations, written directly (no AI call needed).
    const older = new Date(Date.now() - 86_400_000).toISOString()
    const threads = await admin.from('chat_threads').insert([
      { user_id: userId, title: 'Groceries question', display: [{ kind: 'user', text: 'How are groceries going?' }, { kind: 'assistant', text: 'You have **$300** left for groceries.' }], updated_at: older },
      { user_id: userId, title: 'Bills this week', display: [{ kind: 'user', text: 'What bills are due?' }, { kind: 'assistant', text: 'Rent is due on the **1st**.' }], updated_at: new Date().toISOString() },
    ])
    if (threads.error) throw threads.error
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  async function signIn(page: Page) {
    await page.goto('/login')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()
  }

  test('she can set her own safety cushion target, and go back to automatic', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/goals')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your goals')
    await page.getByRole('link', { name: 'Safety cushion' }).click()
    await expect(page.getByText('of $8,400')).toBeVisible()
    await expect(page.getByText('3 × $2,800')).toBeVisible()

    await page.getByRole('button', { name: 'Change' }).click()
    await expect(page.getByText('Leave blank to use 3 months of your bills, groceries and transport ($8,400)')).toBeVisible()
    await page.getByLabel('Your target').fill('5000')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('of $5,000')).toBeVisible()
    await expect(page.getByText(/You set this target yourself/)).toBeVisible()
    // 4,000 left at 200 a month: 20 months.
    const today = todayIso()
    await expect(page.getByText(`Safety money · full by ${monthLabel(readyBy(4000, 200, today)!, today)}`)).toBeVisible()
    await page.reload()
    await expect(page.getByText('of $5,000')).toBeVisible()

    await page.getByRole('button', { name: 'Change' }).click()
    await page.getByLabel('Your target').fill('')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('of $8,400')).toBeVisible()
  })

  test('she makes a goal in two steps, records money and deletes it', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/goals')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByRole('link', { name: 'Add a goal' }).click()
    await expect(page.getByText('Step 1 of 2')).toBeVisible()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Pick what this goal is for.' })).toBeVisible()
    await page.getByRole('radio', { name: 'For my kids' }).check()
    await page.getByLabel('Name it in your own words').fill('Summer camp')
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page.getByText('Step 2 of 2')).toBeVisible()
    await expect(page.getByText('Here’s a plan for “Summer camp”.')).toBeVisible()
    await expect(page.getByRole('radio', { name: '$600' })).toHaveAttribute('aria-checked', 'true')
    // No finished weeks yet, so Sunday leftovers can't be dated.
    await expect(page.getByText('Ready date shows after your first full week · no change to your budget')).toBeVisible()
    await page.getByRole('radio', { name: '$25 every week' }).check()
    await expect(page.getByText('First stop: $100, in about 4 weeks.')).toBeVisible()
    await page.getByRole('button', { name: 'Start my goal' }).click()

    await expect(page).toHaveURL(/\/goals\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Summer camp')
    await expect(page.getByText('of $600')).toBeVisible()
    await expect(page.getByText('$25 a week', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'I put money aside' }).click()
    await expect(page.getByText(/Monelle doesn’t move money/)).toBeVisible()
    await page.getByLabel('How much?').fill('150')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('status')).toContainText('Added $150 to Summer camp')
    const milestones = page.getByRole('list', { name: 'Milestones' })
    await expect(milestones).toContainText('First $100 ✓')
    await expect(milestones).toContainText('A quarter ✓')
    await expect(page.getByText(/^\+\$150 /)).toBeVisible()
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })

    await expect
      .poll(async () => (await admin.from('goal_contributions').select('amount, source').eq('user_id', userId)).data)
      .toEqual([{ amount: 150, source: 'manual' }])
    const goal = (await admin.from('savings_goals').select('current_amount, monthly_contribution, cadence, kind, sunday_leftovers').eq('user_id', userId).eq('title', 'Summer camp').single()).data
    expect(goal).toEqual({ current_amount: 150, monthly_contribution: 108.33, cadence: 'week', kind: 'kids', sunday_leftovers: false })

    // An idea from Monelle, saved with one tap.
    await page.getByRole('button', { name: 'Try it: add $10 more a month' }).click()
    await expect(page.getByRole('status')).toContainText('Summer camp: $10 more a month')

    await page.getByRole('link', { name: 'Back to goals' }).click()
    await expect(page.getByText('For you and the kids')).toBeVisible()
    await expect(page.getByText('$150 of $600')).toBeVisible()

    await page.getByRole('link', { name: /Summer camp/ }).click()
    await page.getByRole('button', { name: 'Change' }).click()
    await page.getByRole('button', { name: 'Delete goal' }).click()
    await expect(page).toHaveURL(/\/goals$/)
    await expect(page.getByText('Summer camp')).toHaveCount(0)
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
    await expect.poll(async () => (await admin.from('goal_contributions').select('id').eq('user_id', userId)).data).toEqual([])
  })

  test('past conversations can be reopened and deleted', async ({ page }, info) => {
    await signIn(page)
    await page.goto('/ask')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    // Each sign-in starts a fresh conversation; earlier ones wait under Past conversations.
    await expect(page.getByText(/Ask me about your money in your own words/)).toBeVisible()
    await expect(page.getByText('Rent is due on the')).toHaveCount(0)

    await page.getByRole('button', { name: 'Past conversations' }).click()
    const sheet = page.getByRole('dialog', { name: 'Past conversations' })
    await expect(sheet.getByText('Bills this week')).toBeVisible()
    await expect(sheet.getByText('open now')).toHaveCount(0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-mona-history.png` })
    await sheet.getByText('Groceries question').click()
    await expect(sheet).toBeHidden()
    await expect(page.getByText('left for groceries')).toBeVisible()

    // It stays open through a refresh and a trip to another page in the same sitting.
    await page.reload()
    await expect(page.getByText('left for groceries')).toBeVisible()
    await page.goto('/home')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.goto('/ask')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await expect(page.getByText('left for groceries')).toBeVisible()
    await page.getByRole('button', { name: 'Past conversations' }).click()
    await expect(sheet.getByText('open now')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()

    if (info.project.name !== 'desktop') return
    await page.getByRole('button', { name: 'Past conversations' }).click()
    await sheet.getByRole('button', { name: 'Delete conversation: Groceries question' }).click()
    await sheet.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(sheet.getByText('Groceries question')).toHaveCount(0)
    await expect(page.getByRole('status')).toContainText('Conversation deleted')
    const left = await admin.from('chat_threads').select('title').eq('user_id', userId)
    expect(left.data).toEqual([{ title: 'Bills this week' }])
  })
})
