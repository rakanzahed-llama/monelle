import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
/** Live tests call the real Anthropic API and cost a few cents. Opt in with MONA_LIVE_AI=1. */
const LIVE = process.env.MONA_LIVE_AI === '1'
const SHOTS = process.env.MONA_SHOTS

test.describe.configure({ mode: 'serial' })

test.describe('Ask Monelle', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Cleo' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    // Income 3,000; essentials 2,050; savings 250: flexible 700, nothing spent yet.
    const answers = Answers.parse({
      firstName: 'Cleo',
      situation: 'separated',
      involvement: 'partner',
      sharesChildCosts: false,
      childSharePct: 50,
      pay: 3000,
      support: null,
      rent: 1400,
      utilities: 0,
      insurance: 0,
      phone: 0,
      groceries: 450,
      transport: 200,
      accounts: [],
      debts: [],
      emergencyMonthly: 250,
      goal: null,
    })
    const r = await db.rpc('complete_onboarding', onboardingRows(answers))
    if (r.error) throw r.error
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('the old /mona address still opens Ask Monelle, at /ask', async ({ page }) => {
    await signIn(page, email, password)
    await page.goto('/mona')
    await expect(page).toHaveURL(/\/ask$/)
    await expect(page.getByRole('heading', { name: 'Ask Monelle' })).toBeVisible()
  })

  test('the page greets her, with suggested prompts above the input', async ({ page }) => {
    await signIn(page, email, password)
    await page.goto('/ask')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await expect(page.getByText('Hi Cleo. Ask me about your money in your own words')).toBeVisible()
    await expect(page.getByRole('button', { name: 'How much can I spend this week?' })).toBeVisible()
    await expect(page.getByLabel('Message Monelle')).toBeVisible()
    await expect(page.getByText('General information, not financial or legal advice.')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('the header stays at the top while a long conversation scrolls', async ({ page }, info) => {
    // A long saved conversation, written directly so no API call is needed.
    const display = Array.from({ length: 12 }, (_, i) => [
      { kind: 'user', text: `Question ${i + 1}` },
      { kind: 'assistant', text: `Answer ${i + 1}. You have **$700** left to spend this month.` },
    ]).flat()
    const t = await admin.from('chat_threads').insert({ user_id: userId, title: 'Long', display, messages: [] }).select('id').single()
    if (t.error) throw t.error

    await signIn(page, email, password)
    await page.goto('/ask')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    // A new sign-in starts fresh, so open the saved conversation from the list.
    await page.getByRole('button', { name: 'Past conversations' }).click()
    await page.getByRole('dialog', { name: 'Past conversations' }).getByText('Long', { exact: true }).click()
    await expect(page.getByText('Answer 12.')).toBeAttached()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(page.getByText('Answer 12.')).toBeInViewport()

    const header = page.getByTestId('mona-header')
    await expect(header.getByRole('heading', { name: 'Ask Monelle' })).toBeInViewport()
    await expect(header.getByRole('button', { name: 'New conversation' })).toBeInViewport()
    expect((await header.boundingBox())?.y).toBeLessThanOrEqual(1)
    // Messages scroll underneath it, not over it.
    const top = await page.evaluate(() => {
      const h = document.querySelector('[data-testid="mona-header"]')!.getBoundingClientRect()
      const el = document.elementFromPoint(h.left + 20, h.top + h.height / 2)
      return !!el?.closest('[data-testid="mona-header"]')
    })
    expect(top).toBe(true)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-mona-scrolled.png` })
    await admin.from('chat_threads').delete().eq('id', t.data.id)
  })

  test('live: answers from her real numbers, and logs spending only after Confirm', async ({ page }, info) => {
    test.skip(!LIVE || info.project.name !== 'desktop', 'Calls the Anthropic API: set MONA_LIVE_AI=1 (runs on desktop only)')
    test.setTimeout(180_000)
    await signIn(page, email, password)
    await page.goto('/ask')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })

    await page.getByLabel('Message Monelle').fill('How much do I have left to spend this month?')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 90_000 })
    await expect(page.getByTestId('mona-reply').last()).toContainText('$700')

    await page.getByLabel('Message Monelle').fill('I spent $20 on lunch today, dining out')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByTestId('confirm-card')
    await expect(card).toBeVisible({ timeout: 90_000 })
    await expect(card).toContainText('$20')
    await expect(card).toContainText('Dining out')
    await expect(card).toContainText('$700 → $680')
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 90_000 })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-mona.png`, fullPage: true })

    // Nothing saved yet.
    const before = await admin.from('transactions').select('id').eq('user_id', userId)
    expect(before.data).toHaveLength(0)

    await card.getByRole('button', { name: 'Confirm' }).click()
    await expect(page.getByRole('status')).toContainText('Added $20 for Dining out')
    await expect(card).toContainText('Confirmed')
    await page.locator('html:not([data-saving])').waitFor({ state: 'attached' })
    const after = await admin.from('transactions').select('amount, source').eq('user_id', userId)
    expect(after.data).toEqual([{ amount: 20, source: 'mona' }])

    // Monelle is told what happened, and the conversation survives a reload.
    await page.reload()
    await expect(page.getByTestId('confirm-card')).toContainText('Confirmed')
    await page.getByLabel('Message Monelle').fill('Did that get saved? How much is left now?')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 90_000 })
    await expect(page.getByTestId('mona-reply').last()).toContainText('$680')

    // Usage was recorded for the limits.
    const usage = await admin.from('ai_usage').select('status, input_tokens, output_tokens, cost_usd').eq('user_id', userId)
    expect(usage.data?.length).toBe(3)
    for (const u of usage.data ?? []) {
      expect(u.status).toBe('done')
      expect(u.input_tokens + u.output_tokens).toBeGreaterThan(0)
    }
    console.log('Ask Monelle test cost (USD):', usage.data?.reduce((t, u) => t + Number(u.cost_usd), 0).toFixed(4))
  })
})

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/home$/)
  // Wait for Home to finish loading, so the next navigation isn't cut short by the sign-in redirect.
  await expect(page.getByTestId('home-greeting')).toBeVisible()
}
