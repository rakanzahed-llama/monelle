/** Requests that never answer: she gets her numbers on the second try, or a Try again button. Never an endless "Loading". */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false, autoRefreshToken: false } })
const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-stuck-${name}.png` })
}

// In the iPhone browser, requests that pass through the service worker can't be held back by a test.
test.use({ serviceWorkers: 'block' })

test.describe('when requests get stuck', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: 'Sarah' } })
    if (error) throw error
    userId = data.user.id
    const done = await admin.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('user_id', userId)
    if (done.error) throw done.error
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
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 })
  }

  test('a sign-in that gets stuck says so, and works on the next tap', async ({ page }, info) => {
    test.setTimeout(90_000)
    let asked = 0
    await page.route('**/auth/v1/token*', () => void asked++)
    await page.goto('/login')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('button', { name: 'Still trying…' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('We couldn’t reach Monelle just now.', { timeout: 30_000 })
    expect(asked).toBe(2)
    await shot(page, '3-sign-in', info.project.name)
    await page.unroute('**/auth/v1/token*')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 })
  })

  test('signing out works even when nothing answers', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the Sign out button is in the sidebar on computers')
    test.setTimeout(60_000)
    await signIn(page)
    await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 25_000 })
    await page.route('**/rest/v1/**', () => undefined)
    await page.route('**/auth/v1/**', () => undefined)
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })
  })

  test('signing out really signs her out, even when her sign-in is old and nothing answers', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the Sign out button is in the sidebar on computers')
    test.setTimeout(90_000)
    await signIn(page)
    await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 25_000 })
    await page.route('**/auth/v1/**', () => undefined)
    // As if she last used Monelle hours ago: her sign-in needs renewing first, and that never gets an answer.
    const aged = await page.evaluate(() => {
      const parts = document.cookie.split('; ').map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)] as const).filter(([n]) => /^sb-.*-auth-token(\.\d+)?$/.test(n)).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      const raw = parts.map(([, v]) => decodeURIComponent(v)).join('').replace(/^base64-/, '')
      const bytes = Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
      const s = JSON.parse(new TextDecoder().decode(bytes)) as { expires_at: number }
      s.expires_at = Math.floor(Date.now() / 1000) - 7200
      const out = 'base64-' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      for (const [n] of parts) document.cookie = `${n}=; Path=/; Max-Age=0`
      const base = parts[0]![0].replace(/\.\d+$/, '')
      for (let i = 0; i * 3180 < out.length; i++) document.cookie = `${base}.${i}=${out.slice(i * 3180, (i + 1) * 3180)}; Path=/; SameSite=Lax`
      return parts.length
    })
    expect(aged).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await expect(page).toHaveURL(/\/login/, { timeout: 25_000 })
    expect((await page.context().cookies()).filter((c) => c.name.startsWith('sb-') && c.value)).toEqual([])
    await page.unroute('**/auth/v1/**')
    await page.goto('/home')
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })
  })

  test('one stuck request is asked for again by itself', async ({ page }) => {
    test.setTimeout(60_000)
    let asked = 0
    await page.route('**/rest/v1/debts*', (route) => (++asked === 1 ? undefined : route.continue()))
    await signIn(page)
    await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 25_000 })
    expect(asked).toBeGreaterThanOrEqual(2)
  })

  test('if nothing answers she can tap Try again', async ({ page }, info) => {
    test.setTimeout(90_000)
    await page.route('**/rest/v1/**', () => undefined)
    await signIn(page)
    await expect(page.getByText('Loading your numbers…')).toBeVisible()
    await expect(page.getByText('Still loading. Your connection may be slow.')).toBeVisible()
    await shot(page, '1-slow', info.project.name)
    const again = page.getByRole('button', { name: 'Try again' })
    await expect(again).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('We couldn’t load your numbers.')).toBeVisible()
    await shot(page, '2-try-again', info.project.name)
    await page.unroute('**/rest/v1/**')
    await again.click()
    await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 20_000 })
  })
})
