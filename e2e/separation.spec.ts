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

const pad = (n: number) => String(n).padStart(2, '0')
const now = new Date()
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const TODAY = iso(now)
const THIS_MONTH = `${TODAY.slice(0, 8)}01`
const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
const LAST_MONTH = iso(prev)
const LAST_MONTH_NAME = prev.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
// Support is due today (or the 28th, late in a long month), so today's deposit matches it.
const PAY_DAY = Math.min(28, now.getDate())

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}
async function saved(page: Page) {
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
}

test.describe.configure({ mode: 'serial' })

test.describe('arrangements, support record, child costs, safety and Monelle Plus', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  const code = `E2E${randomBytes(5).toString('hex').toUpperCase()}`

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Lena' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    const answers = Answers.parse({
      firstName: 'Lena',
      situation: 'separated',
      involvement: 'shared',
      sharesChildCosts: true,
      childSharePct: 50,
      pay: 3000,
      support: { amount: 600, day: PAY_DAY },
      rent: 1200,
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
    // Support due on PAY_DAY, expected since last month. A joint bill due on the 1st he agreed to pay.
    const sup = await db.from('income_sources').update({ pay_day: PAY_DAY, support_since: LAST_MONTH }).eq('is_support', true).select('id').single()
    if (sup.error) throw sup.error
    const bill = await db.from('budget_categories').insert({ name: 'Mortgage', bucket: 'fixed', monthly_limit: 700, due_day: 1, owner: 'joint', split_pct: 50 }).select('id').single()
    if (bill.error) throw bill.error
    const arr = await db.from('arrangements').insert({ title: 'He pays the mortgage', payer: 'former_partner', her_share_pct: 0, category_id: bill.data.id, start_date: LAST_MONTH, notes: 'Agreed at mediation' })
    if (arr.error) throw arr.error
    // A deposit 20 short of the support amount, today.
    const item = await db.from('bank_items').insert({ description: 'ZELLE FROM M REYES', amount: -580, posted_on: TODAY, external_id: 'e2e-1', suggest_skip: true, reason: 'Money in, not spending' })
    if (item.error) throw item.error
    const c = await admin.from('plus_codes').insert({ code, plus_days: 30, uses_remaining: 1 })
    if (c.error) throw c.error
  })

  test.afterAll(async () => {
    await admin.from('plus_codes').delete().eq('code', code)
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  async function signIn(page: Page) {
    await page.goto('/login')
    await ready(page)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()
  }

  test('arrangements flag a missing payment, and support deposits are matched', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/agreements')
    await ready(page)

    // The bill the former partner agreed to pay was due on the 1st and shows no payment.
    const arrangements = page.getByTestId('arrangements')
    await expect(arrangements).toContainText('No payment shows for Mortgage this month')
    await expect(arrangements).toContainText('Agreed at mediation')

    // Support: last month unrecorded, this month due today; today's 580 deposit matches.
    // The old /support address still opens it.
    await page.goto('/support')
    await expect(page).toHaveURL(/\/child-support$/)
    await ready(page)
    const support = page.getByTestId('support-record')
    await expect(support).toContainText('$580 arrived on')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-support.png`, fullPage: true })
    await support.getByRole('button', { name: 'Yes, record it' }).click()
    await expect(support.getByTestId('arrears')).toHaveText('$20')
    await expect(support).not.toContainText('$580 arrived on')

    // Last month: nothing arrived.
    await support.getByRole('button', { name: `Record ${LAST_MONTH_NAME}` }).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByLabel('What happened').selectOption('missed')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(support.getByTestId('arrears')).toHaveText('$620')
    await saved(page)

    await page.goto('/agreements')
    await ready(page)
    await arrangements.getByRole('button', { name: 'It’s paid' }).click()
    await expect(arrangements).not.toContainText('No payment shows for Mortgage')
    await expect(arrangements).toContainText('Paid this month')
    await saved(page)

    const receipts = await admin.from('support_receipts').select('month, status, amount, bank_item_id').eq('user_id', userId).order('month')
    expect(receipts.data).toEqual([
      { month: LAST_MONTH, status: 'missed', amount: 0, bank_item_id: null },
      expect.objectContaining({ month: THIS_MONTH, status: 'partial', amount: 580 }),
    ])
    const item = await admin.from('bank_items').select('status').eq('user_id', userId).single()
    expect(item.data?.status).toBe('skipped')
  })

  test('shared child costs keep a running balance', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    await signIn(page)
    await page.goto('/agreements')
    await ready(page)
    const costs = page.getByTestId('child-costs')
    await expect(costs.getByTestId('owed-balance')).toHaveText('You’re square')
    await costs.getByRole('button', { name: 'Add a cost' }).click()
    let sheet = page.getByRole('dialog')
    await sheet.getByLabel('What was it?').fill('School trip')
    await sheet.getByLabel('Full amount').fill('120')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(costs.getByTestId('owed-balance')).toHaveText('$60')
    await expect(costs).toContainText('Your former partner owes you')
    await costs.getByRole('button', { name: 'They paid me' }).click()
    sheet = page.getByRole('dialog')
    await expect(sheet.getByLabel('Who paid whom')).toHaveValue('former_partner')
    await sheet.getByLabel('Amount').fill('45')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(costs.getByTestId('owed-balance')).toHaveText('$15')
  })

  test('lawyer summary and support history download as dated PDFs', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Downloads; phones use the share sheet')
    await signIn(page)
    for (const [path, button, name] of [
      ['/money', 'Summary for my lawyer (PDF)', `financial-summary-${TODAY}.pdf`],
      ['/child-support', 'Payment history (PDF)', `support-payment-history-${TODAY}.pdf`],
    ] as const) {
      await page.goto(path)
      await ready(page)
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: button }).click()
      const file = await download
      expect(file.suggestedFilename()).toBe(name)
      const bytes = readFileSync((await file.path())!)
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    }
    await page.goto('/profile')
    await ready(page)
    await expect(page.getByRole('button', { name: 'Summary for my lawyer (PDF)' })).toBeVisible()
  })

  test('discreet mode shows a neutral name, even after signing out', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Changes her saved settings')
    test.setTimeout(120_000)
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    await page.getByRole('switch', { name: /Discreet name and icon/ }).click()
    // Saved, then the page reloads so phone browsers pick up the new name.
    await expect(page.getByRole('status')).toContainText('Discreet mode is on')
    await expect(page).toHaveTitle('Notes')
    await expect(page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: 'Notes' })).toBeVisible()
    // No menu row or heading names Monelle.
    const menu = page.getByRole('navigation', { name: 'Main' }).first()
    await expect(menu.getByRole('link', { name: 'Plus', exact: true })).toBeVisible()
    await expect(menu).not.toContainText('Monelle')
    await expect(page.getByRole('heading', { name: 'Plus', exact: true })).toBeVisible()
    await page.goto('/ask')
    await ready(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assistant')
    // No screen names Monelle, in what she sees or what a screen reader says.
    for (const path of ['/home', '/budget', '/goals', '/goals/new', '/more', '/afford', '/week', '/bank', '/money', '/big-sum', '/child-support', '/agreements', '/plan', '/documents', '/path', '/checklist', '/learn', '/learn/glossary', '/credit', '/profile']) {
      await page.goto(path)
      await ready(page)
      await expect(page.locator('[aria-live="polite"]').filter({ hasText: /^(Loading|One moment|Checking|Still)/ })).toHaveCount(0, { timeout: 15_000 })
      await expect(page.locator('html')).toHaveAttribute('data-renamed', '')
      expect(await nameOnScreen(page), path).toEqual([])
    }
    await page.goto('/money')
    await ready(page)
    await expect(page).toHaveTitle('Notes')
    for (const href of await page.locator('link[rel~="icon"]').evaluateAll((ls) => ls.map((l) => l.getAttribute('href') ?? ''))) expect(decodeURIComponent(href)).toContain('#9a9a9a')
    // Signed out, the sign-in page is neutral too.
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await ready(page)
    await expect(page).toHaveTitle('Notes')
    expect(await nameOnScreen(page), '/login').toEqual([])
    // Back to normal.
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    await page.getByRole('switch', { name: /Discreet name and icon/ }).click()
    await expect(page.getByRole('status')).toContainText('Discreet mode is off')
    await expect(page).toHaveTitle('Profile · Monelle')
  })

  test('the app lock hides everything until Face ID or the passcode confirms it’s her', async ({ page, context, browserName }, info) => {
    test.skip(info.project.name !== 'desktop' || browserName !== 'chromium', 'Uses Chrome’s virtual authenticator')
    const cdp = await context.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, hasResidentKey: false, automaticPresenceSimulation: true },
    })
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    // It only turns on once the device has confirmed, so click and wait.
    await page.getByRole('switch', { name: /App lock/ }).click()
    await expect(page.getByRole('switch', { name: /App lock/ })).toBeChecked()

    await page.goto('/money')
    await ready(page)
    const lock = page.getByRole('dialog', { name: 'Monelle' })
    await expect(lock).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What’s mine' })).toBeHidden()
    await expect(page.getByRole('link', { name: 'Quick exit' })).toBeVisible()

    // A device that can't verify her doesn't unlock it.
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
    await lock.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(lock.getByRole('alert')).toHaveText('That didn’t work. Please try again.')
    await expect(page.getByRole('heading', { name: 'What’s mine' })).toBeHidden()

    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
    await lock.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(lock).toBeHidden()
    await expect(page.getByRole('heading', { name: 'What’s mine' })).toBeVisible()

    // "Can't unlock" signs her out; it never lets her straight in.
    await page.reload()
    await page.getByRole('button', { name: 'Can’t unlock? Sign out and sign in again' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/home')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('a Plus code can be redeemed once', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Uses up the code')
    await signIn(page)
    await page.goto('/profile')
    await ready(page)
    await page.getByLabel(/Enter it here/).fill(code.toLowerCase().replace(/(.{4})/g, '$1-'))
    await page.getByRole('button', { name: 'Redeem' }).click()
    await expect(page.getByText(/Monelle Plus is on until/)).toBeVisible()
    await expect(page.getByText('Active', { exact: true })).toBeVisible()
    await page.getByLabel(/Enter it here/).fill(code)
    await page.getByRole('button', { name: 'Redeem' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'already used this code' })).toBeVisible()
  })

  test('the credit report check saves progress, and pages fit a phone', async ({ page }, info) => {
    await signIn(page)
    await page.goto('/checklist')
    await ready(page)
    // Started from the Action checklist (it's also under More → Help).
    await page.getByTestId('credit-card').getByRole('link', { name: 'Start the check' }).click()
    await ready(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Credit report check')
    await expect(page.getByText(/0 of 12 done/)).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    if (info.project.name === 'mobile') {
      for (const path of ['/money', '/profile']) {
        await page.goto(path)
        await ready(page)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/mobile${path.replace('/', '-')}.png`, fullPage: true })
      }
      return
    }
    // React shows the tick on the next frame: click, then wait for it.
    const box = page.getByLabel('Get your free credit report')
    await box.click()
    await expect(box).toBeChecked()
    await expect(page.getByText(/1 of 12 done/)).toBeVisible()
    await saved(page)
    await expect.poll(async () => (await admin.from('checklist_progress').select('task_key').eq('user_id', userId)).data).toEqual([{ task_key: 'cr1' }])
  })
})

/** Every place the page still shows or reads out "Monelle". */
function nameOnScreen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = document.body.innerText.split('\n').filter((l) => l.includes('Monelle'))
    for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
      for (const a of ['aria-label', 'placeholder', 'title', 'alt']) if (el.getAttribute(a)?.includes('Monelle')) found.push(`${a}: ${el.getAttribute(a)}`)
    return found
  })
}
