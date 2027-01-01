import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'
import { totp } from '../tests/helpers/totp'
import { invited } from './invited'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

/** Waits for a fresh 30-second window, so a code isn't reused. */
async function freshCode(secret: string): Promise<string> {
  const wait = 30_000 - (Date.now() % 30_000) + 500
  await new Promise((r) => setTimeout(r, wait))
  return totp(secret)
}

test.describe('public pages, headers and the app manifest', () => {
  test('privacy policy and terms are reachable and marked as drafts', async ({ page }) => {
    await page.goto('/')
    await ready(page)
    await page.getByRole('link', { name: 'Privacy' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy')
    await expect(page.getByRole('note')).toContainText('Draft for legal review')
    await expect(page.getByText(/We don’t sell it/)).toBeVisible()
    await page.getByRole('link', { name: 'Terms of use' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of use')
    await invited(async (signup) => {
      await page.goto(signup)
      await expect(page.getByText(/By creating an account, you confirm you’re 18 or over and agree to the Terms/)).toBeVisible()
    })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('every page is sent with security headers and isn’t cached', async ({ request }) => {
    const r = await request.get('/')
    const h = r.headers()
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
    expect(h['content-security-policy']).toContain(new globalThis.URL(URL).origin)
    expect(h['x-frame-options']).toBe('DENY')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(h['strict-transport-security']).toContain('max-age=')
    expect(h['referrer-policy']).toBe('no-referrer')
    expect(h['cache-control']).toContain('no-store')
  })

  test('installable: a manifest that follows discreet mode, icons and a service worker', async ({ request, page, context }) => {
    const plain = await (await request.get('/manifest.webmanifest')).json()
    expect(plain).toMatchObject({ short_name: 'Monelle', start_url: '/home', display: 'standalone' })
    for (const icon of plain.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200)
    expect((await request.get('/sw.js')).status()).toBe(200)

    await context.addCookies([{ name: 'mona_discreet', value: '1', url: 'http://localhost:3100' }])
    await page.goto('/login')
    await ready(page)
    const neutral = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json())
    expect(neutral).toMatchObject({ name: 'Notes', short_name: 'Notes' })
    expect(JSON.stringify(neutral.icons)).not.toContain('monelle')
    // The logo on the sign-in page: no icon, and the neutral name.
    await expect(page.getByTestId('logo')).toHaveText('Notes', { useInnerText: true })
    await expect(page.getByTestId('logo').locator('img')).toBeHidden()
    // React may add its own copy of a head tag the discreet script changed; every copy must be neutral.
    const values = (sel: string, attr: string) => page.locator(sel).evaluateAll((els, a) => els.map((e) => e.getAttribute(a)), attr)
    await expect.poll(() => values('link[rel="apple-touch-icon"]', 'href')).not.toContain('/icons/monelle-180.png')
    expect(await values('link[rel="apple-touch-icon"]', 'href')).toContain('/icons/notes-180.png')
    await expect.poll(() => values('meta[name="apple-mobile-web-app-title"]', 'content')).not.toContain('Monelle')
    expect(await values('link[rel="manifest"]', 'href')).not.toContain('/manifest.webmanifest')
  })

  test('the health check says only ok, and the alert job needs its secret', async ({ request }) => {
    const health = await request.get('/api/health')
    expect(health.status()).toBe(200)
    expect(health.headers()['cache-control']).toBe('no-store')
    expect(await health.json()).toEqual({ ok: true })
    expect((await request.get('/api/cron/alerts')).status()).toBe(401)
    expect((await request.get('/api/cron/alerts', { headers: { Authorization: 'Bearer wrong-secret-wrong-secret' } })).status()).toBe(401)
  })

  test('the daily reminders job only runs with its secret', async ({ request }) => {
    expect((await request.get('/api/cron/reminders')).status()).toBe(401)
    expect((await request.get('/api/cron/reminders', { headers: { Authorization: 'Bearer wrong-secret-wrong-secret' } })).status()).toBe(401)
    const ok = await request.get('/api/cron/reminders', { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } })
    expect(ok.status()).toBe(200)
    expect(await ok.json()).toMatchObject({ sent: 0, failed: 0, skipped: expect.any(Number) }) // never sends from a computer
  })
})

test.describe('error reports', () => {
  test('a browser error is saved without amounts or numbers, and other sites can’t call the server', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Writes to the error log')
    const marker = `E2E-${randomBytes(3).toString('hex')}`
    await page.goto('/login')
    await ready(page)
    const call = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/_serverFn/'))
    await page.evaluate((m) => {
      setTimeout(() => {
        throw new Error(`${m} failed for card 4111 1111 1111 1111 and $1,250.00 by ana@example.com`)
      })
    }, marker)
    const req = await call
    await expect
      .poll(async () => (await admin.from('error_reports').select('message, route, source').like('message', `%${marker}%`)).data)
      .toEqual([{ message: `Error: ${marker} failed for card [number] and [amount] by [email]`, route: '/login', source: 'client' }])
    await admin.from('error_reports').delete().like('message', `%${marker}%`)

    // The same server function, called from another site, is refused.
    const forged = await page.request.post(req.url(), { headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' }, data: req.postData() ?? '{}' })
    expect(forged.status()).toBe(403)
  })
})

test.describe('two-step sign-in', () => {
  test.describe.configure({ mode: 'serial' })
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  let secret = ''

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Rana' } })
    if (error) throw error
    userId = data.user.id
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    const answers = Answers.parse({
      firstName: 'Rana',
      situation: 'divorced',
      involvement: 'me',
      sharesChildCosts: false,
      childSharePct: 50,
      pay: 3000,
      support: null,
      rent: 1000,
      utilities: 0,
      insurance: 0,
      phone: 0,
      groceries: 300,
      transport: 100,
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

  async function signIn(page: Page) {
    await page.goto('/login')
    await ready(page)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
  }

  test('she turns it on, and from then on her code is needed to see anything', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Changes her account')
    test.setTimeout(120_000)
    await signIn(page)
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    await page.goto('/profile')
    await ready(page)
    const card = page.getByTestId('two-step')
    await card.getByRole('button', { name: 'Turn on two-step sign-in' }).click()
    await expect(card.getByRole('img', { name: /QR code/ })).toBeVisible()
    secret = (await card.getByTestId('totp-secret').innerText()).replace(/\s/g, '')
    await card.getByLabel(/6-digit code the app shows/).fill(totp(secret))
    if (process.env.MONA_SHOTS) await card.screenshot({ path: `${process.env.MONA_SHOTS}/two-step-setup.png` })
    // She has to confirm she saved her setup key before it turns on.
    await expect(card.getByRole('button', { name: 'Turn it on' })).toBeDisabled()
    await card.getByLabel('I’ve saved my setup key somewhere safe').check()
    await card.getByRole('button', { name: 'Turn it on' }).click()
    await expect(card.getByText('On', { exact: true })).toBeVisible()

    // Signed in again: the password alone only gets as far as the code page.
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await expect(page).toHaveURL(/\/login$/)
    await page.waitForFunction(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.name.endsWith('/login'))
    await signIn(page)
    await expect(page).toHaveURL(/\/verify$/)
    await page.goto('/money')
    await expect(page).toHaveURL(/\/verify$/)

    await page.getByLabel('6-digit code').fill('000000')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('alert')).toContainText('didn’t work')
    await page.getByLabel('6-digit code').fill(await freshCode(secret))
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    await page.goto('/money')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s mine')
  })
})
