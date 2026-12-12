import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
})

// Never actually leave for Google during tests.
test.beforeEach(async ({ page }) => {
  await page.route('https://www.google.com/**', (route) => route.fulfill({ body: '<h1>Weather</h1>', contentType: 'text/html' }))
})

test.describe('quick exit', () => {
  test('button leaves instantly and Back does not return to Monelle', async ({ page }) => {
    await page.goto('about:blank')
    await go(page, '/login')
    await page.getByRole('link', { name: 'Quick exit' }).click()
    await expect(page).toHaveURL(/google\.com/)
    await page.goBack()
    await expect(page).not.toHaveURL(/localhost:3100\/login/)
  })


  test('pressing Escape twice leaves too', async ({ page }) => {
    await go(page, '/login')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/google\.com/)
  })
})

test('signed-out visitors are sent to sign in', async ({ page }) => {
  await go(page, '/home')
  await expect(page).toHaveURL(/\/login$/)
})

test.describe('sign in and sign out', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { first_name: 'Ana' },
    })
    if (error) throw error
    userId = data.user.id
  })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test('quick exit signs her out on this device, so going back to Monelle needs her password', async ({ page }) => {
    await go(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).not.toHaveURL(/\/login$/)
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByRole('link', { name: 'Quick exit' }).click()
    await expect(page).toHaveURL(/google\.com/)
    const cookies = await page.context().cookies('http://localhost:3100')
    expect(cookies.filter((c) => c.name.startsWith('sb-'))).toEqual([])
    // Opening Monelle again (in a new tab: the iPhone test browser can't leave the stand-in weather page).
    const again = await page.context().newPage()
    await go(again, '/home')
    await expect(again).toHaveURL(/\/login$/)
  })

  test('wrong password shows a gentle message', async ({ page }) => {
    await go(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText('don’t match')
  })

  test('signs in, then sign-out clears everything', async ({ page }) => {
    await go(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    // She hasn't set up her plan yet, so she starts onboarding.
    await expect(page).toHaveURL(/\/onboarding$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi Ana. What’s brought you here?')

    await page.evaluate(() => localStorage.setItem('mona-test', 'cached'))
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)
    // Sign-out ends with a full page load of /login (the router may get there first on its own).
    await page.waitForFunction(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.name.endsWith('/login'))
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })

    const left = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      // The router rewrites its own scroll positions on the new page; that's not her data.
      session: Object.keys(sessionStorage).filter((k) => !k.startsWith('tsr-scroll-restoration')).length,
      authCookies: document.cookie.split(';').filter((c) => c.trim().startsWith('sb-')).length,
    }))
    expect(left).toEqual({ local: [], session: 0, authCookies: 0 })

    // Opening Monelle again (in a new tab: the iPhone test browser can't leave the stand-in weather page).
    const again = await page.context().newPage()
    await go(again, '/home')
    await expect(again).toHaveURL(/\/login$/)
  })
})

/** Opens a page and waits until the app has loaded, so typing isn't lost. */
async function go(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}
