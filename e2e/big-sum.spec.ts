import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'
import { todayIso } from '../src/lib/dates'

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
  expect(overflow, 'page should not scroll sideways').toBeLessThanOrEqual(0)
}

async function openBigSum(page: Page, mobile: boolean) {
  const nav = page.getByRole('navigation', { name: 'Main' })
  if (mobile) {
    await nav.getByRole('link', { name: /^More/ }).click()
    await page.getByTestId('more').getByRole('link', { name: 'A big sum (settlement, insurance)' }).click()
  } else await nav.getByRole('link', { name: 'A big sum (settlement, insurance)' }).click()
  await expect(page).toHaveURL(/\/big-sum/)
}

async function addSum(page: Page, kind: string, amount: string, accountType: 'A savings account' | 'An everyday account') {
  await page.getByRole('button', { name: 'See my plan' }).click()
  await expect(page.getByRole('alert')).toHaveText('Choose what the money is.')
  await page.getByLabel(kind).check()
  await page.getByLabel('How much?').fill(amount)
  await page.getByLabel('In an account. Add it to What’s mine for me').check()
  await page.getByLabel('What kind of account?').selectOption({ label: accountType })
  await page.getByRole('button', { name: 'See my plan' }).click()
  await expect(page.getByTestId('big-sum-hero')).toContainText(`$${Number(amount).toLocaleString('en-US')}`)
}

test.describe('A big sum', () => {
  test('demo: add a settlement, see the safe order, do a step and find it on Home', async ({ page }, info) => {
    const mobile = info.project.name === 'mobile'
    const writes: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith(URL) && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) writes.push(`${r.method()} ${r.url()}`)
    })
    await page.goto('/')
    await ready(page)
    await page.getByRole('link', { name: 'See an example first' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await ready(page)
    await expect(page.getByTestId('big-sum-card')).toHaveCount(0)

    await openBigSum(page, mobile)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('A big sum')
    await noSideScroll(page)
    await addSum(page, 'A divorce or separation settlement', '25000', 'A savings account')

    // Pause first, then the safe order with her own numbers.
    await page.getByLabel('Give yourself time').click()
    await expect(page.getByLabel('Give yourself time')).toBeChecked()
    const cushion = page.getByTestId('step-cushion')
    await expect(cushion).toContainText('Next step')
    await expect(cushion).toContainText('Fill your safety cushion')
    await expect(cushion).toContainText('$1,650')
    await expect(cushion).toContainText('It’s already in your savings account, so there’s nothing to move.')
    await expect(page.getByText('Pay off Credit card')).toBeVisible()
    await expect(page.getByText('Paying off these debts frees')).toContainText('$160 a month')
    await expect(page.getByTestId('joint-debts')).toContainText('Talk to your lawyer before you pay it.')
    await expect(page.getByTestId('to-decide')).toContainText('$12,230')

    await cushion.getByRole('button', { name: 'Count it' }).click()
    await expect(cushion.getByLabel('How much of it is for your cushion?')).toHaveValue('1650')
    if (SHOTS) await cushion.screenshot({ path: `${SHOTS}/${info.project.name}-big-sum-step.png` })
    await cushion.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('status')).toContainText('Fill your safety cushion: done')
    await expect(page.getByTestId('step-cushion')).toContainText('Done')
    await expect(page.getByText('Next step', { exact: true })).toHaveCount(1)
    await noSideScroll(page)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-big-sum.png`, fullPage: true })

    // Keeping the home: Plan ahead opens with "A bill changes" chosen.
    await page.getByRole('link', { name: /Thinking about keeping the home/ }).click()
    await expect(page).toHaveURL(/\/plan\?try=bill/)
    await expect(page.getByRole('button', { name: 'A bill changes' })).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home', exact: true }).click()
    const card = page.getByTestId('big-sum-card')
    await expect(card).toContainText('Your plan for your settlement')
    await expect(card).toContainText('Next: keep it in an account in your name only')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-big-sum-home.png`, fullPage: true })
    expect(writes).toEqual([])
  })
})

test.describe('A big sum with her own data', () => {
  test.describe.configure({ mode: 'serial' })
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  const today = todayIso()

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Rae' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    // Essentials 1,530 a month (with the card's minimum), so her cushion target is 4,590, with nothing saved yet.
    const answers = Answers.parse({
      firstName: 'Rae',
      situation: 'divorced',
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
    expect((await db.from('debts').insert({ name: 'Store card', balance: 800, interest_rate: 24, minimum_payment: 30 })).error).toBeNull()
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId).catch(() => undefined)
  })

  test('steps she does are saved, with what they changed on What’s mine', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await page.goto('/login')
    await ready(page)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()

    await openBigSum(page, false)
    await addSum(page, 'Life insurance', '10000', 'An everyday account')
    const saved = () => page.locator('html:not([data-saving])').waitFor({ state: 'attached' })

    // From an everyday account, the cushion step moves money to savings.
    const cushion = page.getByTestId('step-cushion')
    await expect(cushion).toContainText('Move $4,590 to your savings account in your bank app.')
    await cushion.getByRole('button', { name: 'I’ve moved it' }).click()
    await cushion.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('step-cushion')).toContainText('Done')

    // Paying a debt: she paid a little less than suggested.
    const debt = page.locator('[data-testid^="step-debt:"]')
    await expect(debt).toContainText('Pay off Store card')
    await debt.getByRole('button', { name: 'I’ve paid it' }).click()
    await debt.getByLabel('How much did you pay to Store card?').fill('900')
    await debt.getByRole('button', { name: 'Save' }).click()
    await expect(debt.getByRole('alert')).toContainText('That’s more than it owes')
    await debt.getByLabel('How much did you pay to Store card?').fill('800')
    await debt.getByRole('button', { name: 'Save' }).click()
    await expect(page.locator('[data-testid^="step-debt:"]')).toContainText('Done')
    await saved()

    const accounts = (await admin.from('financial_accounts').select('name, account_type, balance').eq('user_id', userId).order('name')).data
    expect(accounts).toEqual([
      { name: 'Life insurance', account_type: 'checking', balance: 4610 },
      { name: 'Savings', account_type: 'savings', balance: 4590 },
    ])
    expect((await admin.from('debts').select('balance, minimum_payment').eq('user_id', userId).single()).data).toEqual({ balance: 0, minimum_payment: 0 })
    const sum = (await admin.from('big_sums').select('kind, amount, done').eq('user_id', userId).single()).data!
    expect(sum.kind).toBe('life_insurance')
    expect(sum.amount).toBe(10000)
    expect((sum.done as { key: string; amount: number; on: string }[]).map((x) => [x.key.split(':')[0], x.amount, x.on])).toEqual([
      ['cushion', 4590, today],
      ['debt', 800, today],
    ])
    const c = (await admin.from('goal_contributions').select('amount, source').eq('user_id', userId)).data
    expect(c).toEqual([{ amount: 4590, source: 'plan' }])

    // Still there after a reload.
    await page.reload()
    await ready(page)
    await expect(page.getByTestId('step-cushion')).toContainText('Done')
  })
})
