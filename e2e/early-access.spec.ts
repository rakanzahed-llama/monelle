import { createHash, randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

// Otherwise the phone's service worker sends requests past the ones answered here.
test.use({ serviceWorkers: 'block' })

const shots = process.env.MONA_SHOTS
/** Most tests answer the join here. Only the last one uses the real list, with a made-up email it takes off again. */
const JOIN = /_serverFn/

/** Tells this page that sign-up is open or closed, whatever the live setting is. */
async function pretendSignup(page: Page, open: boolean) {
  await page.route(JOIN, async (r) => {
    // Sent again by the test, so say it's from Monelle's own page or the cross-site guard refuses it.
    const res = await r.fetch({ headers: { ...r.request().headers(), 'sec-fetch-site': 'same-origin' } })
    const body = await res.text()
    // How true (2) and false (3) are written in the answer.
    await r.fulfill({ response: res, body: body.includes('"open"') ? body.replace(/\{"t":2,"s":[23]\}/, `{"t":2,"s":${open ? 2 : 3}}`) : body })
  })
}

test('asks for a real email before sending anything', async ({ page }) => {
  let sent = 0
  await page.route(JOIN, (r) => (r.request().method() === 'POST' ? (sent++, r.abort()) : r.continue()))
  await page.goto('/early-access')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your money, figured out together.')
  if (shots) await page.screenshot({ path: `${shots}/early-1-${test.info().project.name}.png` })
  await page.getByLabel('Your email').fill('not an email')
  await page.getByRole('button', { name: 'Join the list' }).click()
  await expect(page.getByRole('alert')).toHaveText('Please enter a valid email address.')
  expect(sent).toBe(0)
})

test('no answer: never says she’s on the list', async ({ page }) => {
  await page.route(JOIN, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()))
  await page.goto('/early-access')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByLabel('Your email').fill('early@example.com')
  await page.getByRole('button', { name: 'Join the list' }).click()
  await expect(page.getByRole('alert')).toContainText('We don’t know if that worked.')
  await expect(page.getByText('You’re on the list.')).toHaveCount(0)
})

test('joined: says so, and what to look for', async ({ page }) => {
  await page.route(JOIN, (r) =>
    r.request().method() === 'POST'
      ? r.fulfill({ contentType: 'application/json', headers: { 'x-tss-serialized': 'true' }, body: '{"t":10,"i":0,"p":{"k":["result"],"v":[{"t":1,"s":"ok"}]},"o":0}' })
      : r.continue(),
  )
  await page.goto('/early-access')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByLabel('Your email').fill('early@example.com')
  await page.getByRole('button', { name: 'Join the list' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You’re on the list.')
  await expect(page.getByText('You won’t get an email today.')).toBeVisible()
  await expect(page.getByText('Your invitation is ready')).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/early-2-${test.info().project.name}.png` })
})

test('while sign-up is closed, Create an account leads to the list', async ({ page }) => {
  // The live setting stays as it is: only this page is told that sign-up is closed.
  await pretendSignup(page, false)
  await page.goto('/login')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(page).toHaveURL(/\/early-access$/)
  await expect(page.getByLabel('Your email')).toBeVisible()
})

test('the home page button says where it leads, whether sign-up is open or closed', async ({ page }) => {
  for (const [open, says] of [[false, 'Join the early access list'], [true, 'Get started, it’s free']] as const) {
    await page.unrouteAll({ behavior: 'wait' })
    await pretendSignup(page, open)
    await page.goto('/privacy')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('link', { name: says })).toBeVisible()
    if (shots) await page.screenshot({ path: `${shots}/home-${open ? 'open' : 'closed'}-${test.info().project.name}.png` })
  }
})

test('an old invitation explains itself, and leaving waits for a tap', async ({ page }) => {
  await page.goto('/early-access?old=true')
  await expect(page.getByText('That invitation has run out, or it was already used.')).toBeVisible()
  await page.goto(`/early-access?leave=${'a'.repeat(43)}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leave the list?')
  await expect(page.getByRole('button', { name: 'Leave the list' })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/early-3-${test.info().project.name}.png` })
})

test('for real: join, open an invitation, leave the list', async ({ page }) => {
  config({ path: '.env.local', quiet: true })
  const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } })
  const email = `mona-early-${randomBytes(4).toString('hex')}@example.com`
  const row = async () => {
    const { data, error } = await admin.from('early_access').select('invited_at').eq('email', email).maybeSingle()
    if (error) throw error
    return data
  }
  try {
    await page.goto('/early-access')
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    await page.getByLabel('Your email').fill(email)
    await page.getByRole('button', { name: 'Join the list' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('You’re on the list.')
    expect(await row()).toEqual({ invited_at: null })

    // What `npm run early-access -- invite` saves, without sending an email.
    const token = randomBytes(32).toString('base64url')
    const invite = { invited_at: new Date().toISOString(), invite_expires_at: new Date(Date.now() + 86_400_000).toISOString(), invite_hash: createHash('sha256').update(token).digest('hex') }
    const { error } = await admin.from('early_access').update(invite).eq('email', email)
    if (error) throw error

    await page.goto(`/signup?invite=${token}`)
    await expect(page.getByLabel('Email')).toHaveValue(email)
    await expect(page.getByLabel('Email')).not.toBeEditable()
    await expect(page.getByText('Your invitation only works with this email.')).toBeVisible()
    if (shots) await page.screenshot({ path: `${shots}/early-5-${test.info().project.name}.png` })

    await page.goto(`/early-access?leave=${token}`)
    await page.locator('html[data-ready]').waitFor({ state: 'attached' })
    expect(await row()).not.toBeNull()
    await page.getByRole('button', { name: 'Leave the list' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('You’re off the list.')
    expect(await row()).toBeNull()
  } finally {
    await admin.from('early_access').delete().eq('email', email)
  }
})
