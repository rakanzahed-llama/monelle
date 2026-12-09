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

const today = todayIso()
const csv = (lines: string[]) => Buffer.from(['Date,Description,Amount', ...lines.map((l) => `${today},${l}`)].join('\n'))
const STATEMENT = csv(['Fresh Market #214,-41.20', 'Payroll Riverside Clinic,2400.00', 'Transfer to savings,-150', 'Harbor Property Mgmt rent,-900', 'Venmo payment to M. Reyes,-40', "Luigi's Trattoria,-54"])

test.describe.configure({ mode: 'serial' })

test.describe('bank inbox', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Bea' } })
    if (error) throw error
    userId = data.user.id
    // Onboard her directly, the same way the app does.
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    const answers = Answers.parse({
      firstName: 'Bea',
      situation: 'divorced',
      involvement: 'new',
      sharesChildCosts: false,
      childSharePct: 50,
      pay: 3000,
      support: null,
      rent: 900,
      utilities: 100,
      insurance: 0,
      phone: 0,
      groceries: 400,
      transport: 150,
      accounts: [],
      debts: [],
      emergencyMonthly: 100,
      goal: null,
    })
    const r = await db.rpc('complete_onboarding', onboardingRows(answers))
    if (r.error) throw r.error
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('statement upload lands in review with suggestions; she decides what counts', async ({ page }, info) => {
    await signIn(page, email, password)
    // On phones it's under More in the bottom tab bar.
    if (info.project.name === 'mobile') await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^More/ }).click()
    await page.getByRole('link', { name: 'Payments from your bank' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bank payments')

    await page.getByLabel('Choose the file').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv', buffer: STATEMENT })
    await expect(page.getByRole('status')).toContainText('6 transactions added')
    await expect(page.getByRole('tab', { name: 'To review (6)' })).toBeVisible()
    await expect(page.getByText('Money in, not spending')).toBeVisible()
    await expect(page.getByText('Looks like a move between your own accounts')).toBeVisible()
    await expect(page.getByText('Already counted as a bill in your budget')).toBeVisible()
    await expect(page.getByLabel('Category for Fresh Market #214')).toHaveValue(/.+/)
    await expect(page.getByLabel('Category for Fresh Market #214').locator('option:checked')).toHaveText('Groceries')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-bank.png`, fullPage: true })
    await noSideScroll(page)

    // Uploading the same file again adds nothing.
    await page.getByLabel('Choose the file').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv', buffer: STATEMENT })
    await expect(page.getByRole('status')).toContainText('0 transactions added, 6 already here')

    // Include: it counts, and the vendor is remembered.
    await page.getByLabel("Category for Luigi's Trattoria").selectOption({ label: 'Dining out' })
    await page.getByRole('button', { name: "Include Luigi's Trattoria" }).click()
    await expect(page.getByRole('status')).toContainText('Included in Dining out')
    await expect(page.getByRole('tab', { name: 'Included (1)' })).toBeVisible()
    await expect(page.getByText("Luigi's Trattoria goes to Dining out")).toBeVisible()

    // Always skip this vendor.
    const venmo = page.getByTestId('bank-item').filter({ hasText: 'Venmo' })
    await venmo.getByRole('button', { name: 'Always skip this one' }).click()
    await expect(page.getByRole('status')).toContainText('Future transactions from Venmo will be skipped')
    await expect(page.getByText('Always skip Venmo')).toBeVisible()
    await page.getByRole('tab', { name: /Skipped/ }).click()
    await expect(page.getByText('Payments to this place are always skipped.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Include this one' })).toBeVisible()

    // Accept all, then undo.
    await page.getByRole('tab', { name: /To review/ }).click()
    await page.getByRole('button', { name: /Accept Monelle’s suggestions/ }).click()
    await expect(page.getByRole('tab', { name: 'To review (0)' })).toBeVisible()
    await expect(page.getByText('All caught up.')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('tab', { name: 'To review (4)' })).toBeVisible()

    // Home says what's waiting; the spending she included shows on My month, marked as from the bank.
    await saved(page)
    await page.reload()
    await expect(page.getByRole('tab', { name: 'To review (4)' })).toBeVisible()
    await page.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.getByText('4 new payments to check.')).toBeVisible()
    await page.getByRole('link', { name: 'My month', exact: true }).click()
    await expect(page.getByTestId('recent-spending').getByText(/Dining out · .* · from bank/)).toBeVisible()
  })

  test('auto-include, manual rules, and files Monelle can’t read', async ({ page }) => {
    await signIn(page, email, password)
    await page.goto('/bank')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })

    await page.getByRole('switch').check()
    await expect(page.getByRole('status')).toContainText('added automatically')
    await page.getByLabel('Choose the file').setInputFiles({ name: 'more.csv', mimeType: 'text/csv', buffer: csv(["Luigi's Trattoria,-23", 'Brand New Shop,-9', 'Venmo payment to J. Doe,-25']) })
    await expect(page.getByRole('status')).toContainText('3 transactions added, 1 included automatically, 1 skipped by your rules')
    await page.getByRole('tab', { name: /Included/ }).click()
    await expect(page.getByText(/added automatically/)).toBeVisible()

    // A rule she writes herself.
    await page.getByRole('button', { name: 'Add one' }).click()
    await page.getByLabel('If the payment name has the word').fill('brand new')
    await page.getByLabel('Then').selectOption({ label: 'Always skip it' })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Always skip Brand New')).toBeVisible()
    await page.getByRole('button', { name: 'Remove rule for Brand New' }).click()
    await expect(page.getByText('Always skip Brand New')).toHaveCount(0)

    await page.getByLabel('Choose the file').setInputFiles({ name: 'odd.csv', mimeType: 'text/csv', buffer: Buffer.from('When,What\n1,2') })
    await expect(page.getByRole('heading', { name: 'Couldn’t read that file' })).toBeVisible()
    await expect(page.getByText('Found: When, What.')).toBeVisible()
    await page.getByRole('button', { name: 'OK' }).click()
    await noSideScroll(page)
  })
})

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/home$/)
  // Let Home finish loading, so the next page.goto doesn't collide with it.
  await expect(page.getByTestId('home-greeting')).toBeVisible()
}

/** Waits until every change has been saved. */
async function saved(page: Page) {
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}
