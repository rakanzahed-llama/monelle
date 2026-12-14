/** When something fails she's told whose side it's on, and a failure on our side is noted without anything she typed. */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false, autoRefreshToken: false } })
const SHOTS = process.env.MONA_SHOTS // set to a folder to save screenshots for review
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-failures-${name}.png` })
}
const OUR_SIDE = 'The problem is on our side, not yours.'
const refused = { status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '23514', message: 'bad value "Ana owes 450"', details: null, hint: null }) }

// In the iPhone browser, requests that pass through the service worker can't be changed by a test.
test.use({ serviceWorkers: 'block' })

// In the iPhone browser, requests that pass through the service worker can't be held back by a test.
test.use({ serviceWorkers: 'block' })

test.describe('when something fails', () => {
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

  async function open(page: Page, path: string) {
    await page.goto(path)
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  }
  async function signIn(page: Page) {
    await open(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('home-greeting')).toBeVisible({ timeout: 25_000 })
  }
  const logged = async () => ((await admin.from('error_reports').select('message').eq('user_id', userId)).data ?? []).map((r) => r.message)
  const bills = (page: Page) => page.getByRole('checkbox', { name: 'One of your bills is due today or tomorrow' })

  test('a change that won’t save, on our side and on hers', async ({ page }, info) => {
    await signIn(page)
    await open(page, '/profile')
    await expect(bills(page)).toBeChecked()
    await page.route('**/rest/v1/profiles*', (route) => (route.request().method() === 'PATCH' ? route.abort('internetdisconnected') : route.continue()))
    await bills(page).click()
    // The request went out and no answer came, so it might have saved.
    await expect(page.getByText('We don’t know yet if that was saved. Check that you’re connected to the internet, then look here before you try again.')).toBeVisible()
    await page.unroute('**/rest/v1/profiles*')
    await expect(bills(page)).toBeChecked()

    // No signal at all: it certainly didn't save, and it never says it did.
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }))
    await bills(page).click()
    await expect(page.getByText('That didn’t save. Check that you’re connected to the internet, then try again.')).toBeVisible()
    await expect(bills(page)).toBeChecked()
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }))

    await page.route('**/rest/v1/profiles*', (route) => (route.request().method() === 'PATCH' ? route.fulfill(refused) : route.continue()))
    await bills(page).click()
    await expect(page.getByText(`That didn’t save. ${OUR_SIDE}`)).toBeVisible()
    await expect(bills(page)).toBeChecked()
    await shot(page, '1-save', info.project.name)
    await expect.poll(logged).toContain('Error: Failed: save (23514)')
    expect((await logged()).join()).not.toContain('Ana')
  })

  test('her numbers won’t load because of us', async ({ page }, info) => {
    await signIn(page)
    await page.route('**/rest/v1/debts*', (route) => route.fulfill(refused))
    await open(page, '/money')
    await expect(page.getByText(`We couldn’t load your numbers. ${OUR_SIDE}`)).toBeVisible()
    await shot(page, '2-load', info.project.name)
    await expect.poll(logged).toContain('Error: Failed: load (23514)')
    await page.unroute('**/rest/v1/debts*')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText('We couldn’t load your numbers.')).toHaveCount(0)
  })

  test('Ask Monelle fails, or stops half way', async ({ page }, info) => {
    await signIn(page)
    await open(page, '/ask')
    const ask = async () => {
      await page.getByLabel('Message Monelle').fill('What bills are due soon?')
      await page.getByRole('button', { name: 'Send' }).click()
    }
    await page.route('**/api/mona', (route) => route.fulfill({ status: 504, body: 'timed out' }))
    await ask()
    await expect(page.getByText(`I couldn’t answer that. ${OUR_SIDE}`)).toBeVisible()
    await page.unroute('**/api/mona')

    await page.route('**/api/mona', (route) => route.fulfill({ status: 200, body: '{"t":"text","d":"Your next bill is"}\n' }))
    await ask()
    const cutOff = page.getByText('My answer got cut off.')
    await expect(cutOff).toBeVisible()
    // Not hidden behind the box she types in.
    const box = page.locator('form', { has: page.getByLabel('Message Monelle') })
    await expect.poll(async () => (await cutOff.boundingBox())!.y + (await cutOff.boundingBox())!.height - (await box.boundingBox())!.y).toBeLessThanOrEqual(0)
    await shot(page, '3-ask', info.project.name)
    await expect.poll(logged).toEqual(expect.arrayContaining(['Error: Failed: ask (504)', 'Error: Failed: ask (cut_off)']))
  })

  test('Delete my data never says nothing was deleted when it can’t know', async ({ page }, info) => {
    await signIn(page)
    await open(page, '/profile')
    await page.getByRole('button', { name: 'Delete my data' }).click()
    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await page.route('**/_serverFn/**', (route) => route.abort('internetdisconnected'))
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(page.getByText('We don’t know yet if everything was deleted. Check that you’re connected to the internet, then tap Delete everything again.')).toBeVisible()
    await shot(page, '4-delete', info.project.name)
    expect((await admin.auth.admin.getUserById(userId)).data.user?.id).toBe(userId)
  })

  test('a slow save never says it’s saved before it is', async ({ page }) => {
    await signIn(page)
    await open(page, '/money')
    const noDebts = page.getByRole('switch', { name: /I don’t have any debts/ })
    let answer = () => {}
    const held = new Promise<void>((ok) => (answer = ok))
    await page.route('**/rest/v1/profiles*', async (route) => {
      if (route.request().method() === 'PATCH') await held
      await route.continue()
    })
    await noDebts.check()
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
    await expect(page.getByText('Still saving. Please keep Monelle open.')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Noted: no debts')).toHaveCount(0)
    answer()
    await expect(page.getByText('Noted: no debts')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(noDebts).not.toBeChecked()
    await page.unroute('**/rest/v1/profiles*')
    // While the next change saves, the last one's Undo isn't there to be tapped by mistake.
    await noDebts.check()
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
    await page.route('**/rest/v1/profiles*', async (route) => {
      if (route.request().method() === 'PATCH') await page.waitForTimeout(2_000)
      await route.continue()
    })
    await noDebts.uncheck()
    expect(await page.getByRole('button', { name: 'Undo' }).count()).toBe(0)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect.poll(async () => (await admin.from('profiles').select('no_debts').eq('user_id', userId).single()).data?.no_debts).toBe(false)
  })

  test('nothing is deleted while a bank may still be sharing', async ({ page }, info) => {
    // A bank whose company isn't set up here, so it can't be disconnected.
    const bank = await admin.from('bank_connections').insert({ user_id: userId, provider: 'lean', institution: 'First Bank' }).select('id').single()
    if (bank.error) throw bank.error
    const key = await admin.from('bank_connection_secrets').insert({ connection_id: bank.data.id, user_id: userId, access_token: 'not-a-real-key' })
    if (key.error) throw key.error
    await signIn(page)
    await open(page, '/profile')
    await page.getByRole('button', { name: 'Delete my data' }).click()
    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(page.getByText('We couldn’t disconnect First Bank.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete now anyway' })).toBeEnabled()
    await shot(page, '9-bank', info.project.name)
    expect((await admin.auth.admin.getUserById(userId)).data.user?.id).toBe(userId)
    await admin.from('bank_connections').delete().eq('id', bank.data.id)
  })

  test('lines in a bank file that couldn’t be read are counted out loud', async ({ page }, info) => {
    await signIn(page)
    await open(page, '/bank')
    const today = new Date().toLocaleDateString('en-CA')
    await page.getByLabel('Choose the file').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(`Date,Description,Amount\n${today},Corner Shop,-9\nsoon,Mystery Shop,-12\n${today},No Amount,n/a`) })
    await expect(page.getByText('2 lines in your file aren’t here.')).toBeVisible()
    await expect(page.getByText('Corner Shop')).toBeVisible()
    await shot(page, '10-file', info.project.name)
    await page.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(page.getByText('2 lines in your file aren’t here.')).toHaveCount(0)
  })

  test('who can see her information never looks empty when it can’t load', async ({ page }, info) => {
    await signIn(page)
    await page.route('**/rest/v1/helpers*', (route) => route.fulfill(refused))
    await open(page, '/profile')
    const card = page.getByTestId('helpers')
    await expect(card.getByRole('alert')).toContainText(`We couldn’t load who can see your information. ${OUR_SIDE} Wait a few minutes`)
    await expect(card.getByRole('button', { name: 'Invite a helper' })).toBeDisabled()
    await card.scrollIntoViewIfNeeded()
    await shot(page, '6-helpers', info.project.name)
    await page.unroute('**/rest/v1/helpers*')
    await card.getByRole('button', { name: 'Try again' }).click()
    await expect(card.getByRole('button', { name: 'Invite a helper' })).toBeEnabled()
  })

  test('the lawyer summary is still made, and says her documents are missing', async ({ page }, info) => {
    await signIn(page)
    await page.route('**/rest/v1/documents*', (route) => route.fulfill(refused))
    await open(page, '/profile')
    await page.getByRole('button', { name: 'Summary for my lawyer (PDF)' }).click()
    await expect(page.getByText('Your summary is ready, but the list of your documents isn’t in it.')).toBeVisible()
    await shot(page, '7-summary', info.project.name)
  })

  test('a sign-in link that doesn’t work says why', async ({ page }, info) => {
    await page.goto('/auth/callback?code=not-a-real-code')
    await expect(page).toHaveURL(/\/login\?error=opened$/)
    await expect(page.getByRole('alert')).toContainText('This happens if you open it on a different phone or computer.')
    await shot(page, '8-link', info.project.name)
    await page.goto('/auth/callback?error=access_denied&error_code=otp_expired')
    await expect(page.getByRole('alert')).toContainText('That link is too old, or it was already used.')
  })

  test('signing in fails because of us, not because of her password', async ({ page }, info) => {
    const since = new Date().toISOString()
    await page.route('**/auth/v1/token*', (route) => route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":500,"error_code":"unexpected_failure","msg":"Database error"}' }))
    await open(page, '/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Password/).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toHaveText(`We couldn’t sign you in. ${OUR_SIDE} Please tap Sign in again in a few minutes.`)
    await shot(page, '5-sign-in', info.project.name)
    // Noted as ours. Nobody is signed in, so the entry has no user id.
    await expect.poll(async () => (await admin.from('error_reports').select('id').eq('message', 'Error: Failed: sign-in (500)').gte('created_at', since)).data?.length ?? 0).toBeGreaterThan(0)
  })
})
