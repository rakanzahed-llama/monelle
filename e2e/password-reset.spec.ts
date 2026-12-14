import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)

async function go(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

test.describe('forgot your password', () => {
  // The app's service worker would send the request itself, out of reach of page.route.
  test.use({ serviceWorkers: 'block' })

  test('asks for a link without saying whether the account exists', async ({ page }) => {
    // Never send a real email from tests: answer the request the way Supabase does.
    const asked: string[] = []
    await page.route(`${URL}/auth/v1/recover**`, (route) => {
      asked.push(route.request().url())
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    })
    await go(page, '/login')
    await page.getByRole('link', { name: 'Forgot your password?' }).click()
    await expect(page).toHaveURL(/\/forgot-password$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Forgot your password')

    await page.getByRole('button', { name: 'Send me a link' }).click()
    await expect(page.getByRole('alert')).toHaveText('Please enter a valid email address.')
    expect(asked).toEqual([])

    await page.getByLabel('Email').fill('someone@example.com')
    await page.getByRole('button', { name: 'Send me a link' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email')
    await expect(page.getByRole('status').filter({ hasText: 'spam folder' })).toContainText('Open it on this phone or computer')
    expect(asked).toHaveLength(1)
    expect(decodeURIComponent(asked[0]!)).toContain('/auth/callback?next=reset')
  })

  test('a link that doesn’t work says why and offers a new one', async ({ page }) => {
    await page.goto('/auth/callback?next=reset&code=not-a-real-code')
    await expect(page).toHaveURL(/\/forgot-password\?error=link$/)
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await expect(page.getByRole('alert')).toContainText('That link didn’t work.')
    await expect(page.getByRole('button', { name: 'Send me a link' })).toBeVisible()
  })

  test('the new-password page needs the link first', async ({ page }) => {
    await page.goto('/reset-password')
    await expect(page).toHaveURL(/\/forgot-password\?error=link$/)
  })
})

test.describe('choosing a new password', () => {
  let userId = ''
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const oldPassword = randomBytes(18).toString('base64url')
  const newPassword = randomBytes(18).toString('base64url')

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, password: oldPassword, email_confirm: true, user_metadata: { first_name: 'Ana' } })
    if (error) throw error
    userId = data.user.id
  })

  test.use({ serviceWorkers: 'block' })

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId).catch(() => undefined)
  })

  test('saves it, signs out other devices, and the old one stops working', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough for saved data')
    // Another device, signed in with the old password.
    const other = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    const otherSession = (await other.auth.signInWithPassword({ email, password: oldPassword })).data.session
    expect(otherSession).not.toBeNull()

    // The reset link signs her in; here she signs in the usual way, then opens the page.
    await go(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(oldPassword)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).not.toHaveURL(/\/login$/)
    await go(page, '/reset-password')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a new password')

    await page.getByLabel(/^New password/).fill(newPassword)
    await page.getByLabel('Type it again').fill(`${newPassword}x`)
    // Each box has its own eye button.
    await page.getByRole('button', { name: 'Show new password' }).click()
    await expect(page.getByLabel(/^New password/)).toHaveAttribute('type', 'text')
    await expect(page.getByLabel('Type it again')).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show the one you typed again' }).click()
    await expect(page.getByLabel('Type it again')).toHaveAttribute('type', 'text')
    if (process.env.MONA_SHOTS) await page.screenshot({ path: `${process.env.MONA_SHOTS}/${test.info().project.name}-password-4-reset.png` })
    await page.getByRole('button', { name: 'Save my new password' }).click()
    await expect(page.getByRole('alert')).toHaveText('The two passwords don’t match. Please type them again.')

    await page.getByLabel('Type it again').fill(newPassword)
    await page.getByRole('button', { name: 'Save my new password' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your password is changed')

    const fresh = () => createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    expect((await fresh().auth.signInWithPassword({ email, password: oldPassword })).error).not.toBeNull()
    expect((await fresh().auth.signInWithPassword({ email, password: newPassword })).error).toBeNull()
    // The other device's session was ended: it can no longer refresh.
    expect((await fresh().auth.refreshSession({ refresh_token: otherSession!.refresh_token })).error).not.toBeNull()
  })

  test('says so when other devices couldn’t be signed out', async ({ page }, info) => {
    const me = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
    const made = await admin.auth.admin.createUser({ email: me, password: oldPassword, email_confirm: true, user_metadata: { first_name: 'Ana' } })
    if (made.error) throw made.error
    try {
      await go(page, '/login')
      await page.getByLabel('Email').fill(me)
      await page.getByLabel(/^Password/).fill(oldPassword)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page).not.toHaveURL(/\/login$/)
      await go(page, '/reset-password')
      await page.route('**/auth/v1/logout**', (route) => route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":500,"msg":"x"}' }))
      await page.getByLabel(/^New password/).fill(newPassword)
      await page.getByLabel('Type it again').fill(newPassword)
      await page.getByRole('button', { name: 'Save my new password' }).click()
      await expect(page.getByRole('alert')).toContainText('We couldn’t sign you out on your other phones and computers.')
      if (process.env.MONA_SHOTS) await page.screenshot({ path: `${process.env.MONA_SHOTS}/${info.project.name}-truth-1-password.png` })
      await page.unroute('**/auth/v1/logout**')
      await page.getByRole('button', { name: 'Sign out my other devices' }).click()
      await expect(page.getByText('We signed you out on your other phones and computers.')).toBeVisible()
    } finally {
      await admin.auth.admin.deleteUser(made.data.user.id)
    }
  })
})
