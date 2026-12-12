import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'
import { addDays, checkinWeekStart } from '../src/lib/finance'
import { todayIso } from '../src/lib/dates'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const SHOTS = process.env.MONA_SHOTS

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

test.describe('Sunday check-in', () => {
  test('demo: the card on Home, choosing another goal, and keeping it', async ({ page }, info) => {
    const writes: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith(URL) && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) writes.push(`${r.method()} ${r.url()}`)
    })
    await page.goto('/')
    await ready(page)
    await page.getByRole('link', { name: 'See an example first' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await ready(page)

    const card = page.getByTestId('checkin-card')
    await expect(card).toContainText(/check-in .*is ready/)
    await expect(card).toContainText('left over')
    await card.click()
    await expect(page).toHaveURL(/\/week$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your week')
    await expect(page.getByTestId('week-card')).toContainText(/spent of \$161\.54/)

    const leftover = page.getByTestId('leftover')
    // Her Sunday leftovers go to Weekend by the sea, so that's suggested first.
    await expect(leftover.getByRole('heading')).toHaveText('Put it toward Weekend by the sea?')
    await expect(leftover).toContainText('Then move it to your savings in your bank app.')
    // Both other choices are there, side by side.
    await expect(leftover.getByRole('button', { name: 'Pick another goal' })).toBeVisible()
    await expect(leftover.getByRole('button', { name: 'Keep it this week' })).toBeVisible()
    await leftover.getByRole('button', { name: 'Pick another goal' }).click()
    await leftover.getByRole('radio', { name: /Summer camp/ }).click()
    await expect(leftover.getByRole('heading')).toHaveText('Put it toward Summer camp?')
    await expect(leftover.getByRole('button', { name: /^Put \$[\d,.]+ toward Summer camp$/ })).toBeVisible()
    await expect(leftover).toContainText(/Summer camp would be ready/)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-week.png`, fullPage: true })

    await leftover.getByRole('button', { name: 'Keep it this week' }).click()
    await expect(page.getByTestId('checkin-done')).toContainText('You kept it this week. That’s fine too.')
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await expect(page.getByTestId('spend-card')).toBeVisible()
    await expect(page.getByTestId('checkin-card')).toHaveCount(0)
    expect(writes).toEqual([])
  })
})

test.describe('Sunday check-in with her own data', () => {
  test.describe.configure({ mode: 'serial' })
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  const today = todayIso()
  const monday = checkinWeekStart(today)
  const sunday = addDays(monday, 6)

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Rae' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    // Flexible money 3,000 - 1,000 - 500 - 100 (cushion) - 50 (holiday) = 1,350 a month: 311.54 a week.
    const answers = Answers.parse({
      firstName: 'Rae',
      situation: 'separated',
      involvement: 'shared',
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
    // She started three weeks ago, spent $100 on flexible things last week and has a holiday goal.
    expect((await admin.from('profiles').update({ onboarded_at: `${addDays(monday, -14)}T09:00:00Z` }).eq('user_id', userId)).error).toBeNull()
    const flex = (await db.from('budget_categories').select('id').eq('bucket', 'flexible').limit(1).single()).data!.id
    expect((await db.from('transactions').insert({ category_id: flex, amount: 100, spent_on: addDays(monday, 1) })).error).toBeNull()
    expect((await db.from('savings_goals').insert({ title: 'Holiday', target_amount: 1000, current_amount: 0, monthly_contribution: 50, kind: 'freedom' })).error).toBeNull()
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId).catch(() => undefined)
  })

  test('putting the leftover toward a goal is saved, and the card goes away', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await page.goto('/login')
    await ready(page)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()

    const card = page.getByTestId('checkin-card')
    await expect(card).toContainText('You have $211.54 left over.')
    await card.click()
    await expect(page.getByTestId('week-card')).toContainText('Nicely done. You stayed inside your week.')
    await expect(page.getByTestId('week-card')).toContainText('$100 spent of $311.54')
    const leftover = page.getByTestId('leftover')
    await expect(leftover.getByRole('heading')).toHaveText('Put it toward Holiday?')
    await leftover.getByRole('button', { name: 'Put $211.54 toward Holiday' }).click()
    await expect(page.getByTestId('checkin-done')).toContainText('You put $211.54 toward Holiday.')
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })

    const goal = (await admin.from('savings_goals').select('id, current_amount').eq('user_id', userId).eq('title', 'Holiday').single()).data!
    expect(goal.current_amount).toBe(211.54)
    const c = (await admin.from('goal_contributions').select('goal_id, amount, contributed_on, source').eq('user_id', userId)).data
    expect(c).toEqual([{ goal_id: goal.id, amount: 211.54, contributed_on: sunday, source: 'sunday_leftover' }])
    expect((await admin.from('profiles').select('checkin_week').eq('user_id', userId).single()).data?.checkin_week).toBe(monday)

    await page.goto('/home')
    await ready(page)
    await expect(page.getByTestId('spend-card')).toBeVisible()
    await expect(page.getByTestId('checkin-card')).toHaveCount(0)
  })
})
