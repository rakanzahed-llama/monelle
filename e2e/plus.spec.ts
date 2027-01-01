import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { Answers, onboardingRows } from '../src/lib/onboarding'
import { totp } from '../tests/helpers/totp'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const SHOTS = process.env.MONA_SHOTS
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

interface Person {
  id: string
  email: string
  password: string
}

async function person(name: string, opts: { onboard?: boolean; plus?: boolean } = {}): Promise<Person> {
  const email = `mona-e2e-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: name } })
  if (error) throw error
  const id = data.user.id
  if (opts.onboard) {
    const db = createClient(URL, process.env.VITE_SUPABASE_ANON_KEY ?? '', noSession)
    await db.auth.signInWithPassword({ email, password })
    const answers = Answers.parse({
      firstName: name,
      situation: 'separated',
      involvement: 'shared',
      sharesChildCosts: true,
      childSharePct: 50,
      pay: 3000,
      support: { amount: 600, day: 5 },
      rent: 1200,
      utilities: 0,
      insurance: 0,
      phone: 0,
      groceries: 400,
      transport: 100,
      accounts: [{ name: 'Everyday', type: 'checking', balance: 1500, owner: 'mine' }],
      debts: [],
      emergencyMonthly: 100,
      goal: null,
    })
    const r = await db.rpc('complete_onboarding', onboardingRows(answers))
    if (r.error) throw r.error
  }
  if (opts.plus) await admin.from('plus_redemptions').insert({ user_id: id, code: `E2E${id.slice(0, 8)}`.toUpperCase(), plus_until: new Date(Date.now() + 30 * 86_400_000).toISOString() })
  return { id, email, password }
}

async function cleanup(p: Person | undefined) {
  if (!p) return
  const files = await admin.storage.from('documents').list(p.id)
  if (files.data?.length) await admin.storage.from('documents').remove(files.data.map((f) => `${p.id}/${f.name}`))
  await admin.auth.admin.deleteUser(p.id)
}

async function signIn(page: Page, p: Person, path = '/login') {
  await page.goto(path)
  await ready(page)
  await page.getByLabel('Email').fill(p.email)
  await page.getByLabel(/^Password/).fill(p.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test.describe('plan ahead (example household)', () => {
  test('three months ahead and “what if”, on a phone and a computer', async ({ page }, info) => {
    // Always the 10th: on the 1st her pay has just arrived, so starting from $0 isn't tight.
    const tenth = new Date()
    tenth.setDate(10)
    await page.clock.setFixedTime(tenth)
    await page.goto('/')
    await ready(page)
    await page.getByRole('link', { name: 'See an example first' }).click()
    await expect(page).toHaveURL(/\/home$/)
    await page.goto('/plan')
    await ready(page)
    // The answer comes first, then each month and its weeks.
    const answer = page.getByTestId('plan-answer')
    await expect(answer.getByRole('heading')).toHaveText(/tight weeks? coming up\.$/)
    const ahead = page.getByTestId('look-ahead')
    const month = ahead.getByRole('button').first()
    await month.click()
    await expect(month).toHaveAttribute('aria-expanded', 'true')
    await ahead.getByRole('list').getByRole('list').getByRole('button').first().click()
    await expect(ahead.getByText('Groceries, transport and spending money')).toBeVisible()
    // With nothing to start from: which week, by how much, what helps, and why.
    await page.getByRole('button', { name: 'Change it' }).click()
    await page.getByLabel('How much is in your everyday account today?').fill('0')
    // Done puts the box away and keeps the amount.
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByLabel('How much is in your everyday account today?')).toBeHidden()
    await expect(page.getByText('This counts from the $0 in your everyday account.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Change it' })).toBeFocused()
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText(/^\d+ tight weeks? coming up\.$/)
    const why = answer.getByTestId('tight-explained')
    await expect(why).toContainText('What can help')
    await expect(why).toContainText(/less (a week until|between now and)/)
    await why.getByText('Why this happens').click()
    await expect(why.getByText(/^Everyday spending/)).toBeVisible()
    await expect(ahead.getByText('Not enough').first()).toBeVisible()

    // What if: pick one, type an amount (never a minus sign), read one answer.
    const wi = page.getByTestId('what-if')
    await wi.getByRole('button', { name: /My support payments stop/ }).click()
    const said = wi.getByTestId('what-if-answer')
    await expect(said).toContainText('Now$162')
    await expect(said).toContainText('If this happens$23')
    await expect(said.getByRole('link', { name: 'Talk it through with Monelle' })).toBeVisible()
    await wi.getByRole('button', { name: 'Try something else' }).click()
    await wi.getByRole('button', { name: /something big to pay once/ }).click()
    await wi.getByLabel('How much do you need to pay?').fill('-2000')
    await expect(wi.getByLabel('How much do you need to pay?')).toHaveValue('2000')
    await expect(said).toContainText('Your savings would cover it.')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-plan.png`, fullPage: true })
  })
})

test.describe('Monelle Plus with real accounts', () => {
  test.describe.configure({ mode: 'serial' })
  let free: Person | undefined
  let owner: Person | undefined
  let helper: Person | undefined

  test.beforeAll(async () => {
    ;[free, owner, helper] = await Promise.all([person('Fay', { onboard: true }), person('Olive', { onboard: true, plus: true }), person('Hana')])
  })
  test.afterAll(async () => {
    await Promise.all([cleanup(free), cleanup(owner), cleanup(helper)])
  })

  test('without Plus: everything she needs stays free, and Plus is explained calmly', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'One run is enough')
    await signIn(page, free!)
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    // Plan ahead and helpers are free.
    await page.goto('/plan')
    await expect(page.getByRole('heading', { name: 'What if something changes?' })).toBeVisible()
    await expect(page.getByTestId('plus-note')).toHaveCount(0)
    await page.goto('/documents')
    await expect(page.getByTestId('plus-note')).toContainText('Adding documents is part of Monelle Plus')
    await page.goto('/profile')
    await expect(page.getByTestId('helpers').getByRole('button', { name: 'Invite a helper' })).toBeEnabled()
    // The Monelle Plus section shows the prices; paying isn't built yet.
    const plus = page.getByTestId('mona-plus')
    await expect(plus).toContainText('100 Ask Monelle questions a month')
    await expect(plus).toContainText('$4.99')
    await expect(plus).toContainText('$49')
    await expect(plus).toContainText('You can’t pay for Plus in Monelle yet')
    await page.goto('/bank')
    // With or without Plaid set up, connecting is Plus and statements stay free.
    await expect(page.getByTestId('live-bank')).toContainText('Uploading a statement stays free')

    // Ask Monelle: 30 free questions a calendar month, counted under the input.
    const at = new Date().toISOString()
    const asked = (n: number, status = 'done') => Array.from({ length: n }, () => ({ user_id: free!.id, status, created_at: at }))
    await admin.from('ai_usage').insert([...asked(3), ...asked(2, 'failed')])
    await page.goto('/ask')
    await expect(page.getByTestId('mona-allowance')).toHaveText('27 of 30 free questions left this month')
    await admin.from('ai_usage').insert(asked(27))
    await page.reload()
    await expect(page.getByTestId('mona-allowance')).toHaveCount(0)
    await expect(page.getByTestId('mona-used-up')).toContainText('You’ve used your 30 free questions for this month.')
    await expect(page.getByLabel('Message Monelle')).toBeDisabled()
  })

  test('documents: add, link to an arrangement, and delete', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Saves files')
    await signIn(page, owner!)
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    await page.goto('/documents')
    await ready(page)
    await page.getByLabel('File').setInputFiles({ name: 'custody_agreement.pdf', mimeType: 'application/pdf', buffer: PDF })
    await expect(page.getByLabel('Name')).toHaveValue('custody agreement')
    await page.getByLabel('Name').fill('Temporary custody agreement')
    await page.getByRole('button', { name: 'Save document' }).click()
    const list = page.getByTestId('documents')
    await expect(list).toContainText('Temporary custody agreement')
    await expect(list).toContainText('Agreement')
    const stored = await admin.from('documents').select('storage_path, size_bytes').eq('user_id', owner!.id)
    expect(stored.data).toHaveLength(1)
    expect((await admin.storage.from('documents').download(stored.data![0]!.storage_path)).error).toBeNull()

    // Wrong kind of file.
    await page.getByLabel('File').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    await expect(page.getByRole('alert').filter({ hasText: 'PDF or a photo' })).toBeVisible()

    await list.getByRole('button', { name: 'Delete Temporary custody agreement' }).click()
    await page.getByRole('dialog', { name: 'Delete document' }).getByRole('button', { name: 'Delete' }).click()
    await expect(list).toContainText('No documents yet')
    await expect.poll(async () => (await admin.storage.from('documents').list(owner!.id)).data?.length).toBe(0)
  })

  test('a trusted helper: invite, two-step sign-in, read-only view, then removed', async ({ page, browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'Two accounts')
    test.setTimeout(120_000)
    await signIn(page, owner!)
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    await page.goto('/profile')
    await ready(page)
    const card = page.getByTestId('helpers')
    await card.getByRole('button', { name: 'Invite a helper' }).click()
    const sheet = page.getByRole('dialog', { name: 'Invite a helper' })
    await sheet.getByLabel('Who is it?').fill('Hana, legal aid')
    // Support and arrangements are ticked to start with; add shared child costs.
    await sheet.getByLabel(/Shared child costs/).check()
    await sheet.getByRole('button', { name: 'Create invite link' }).click()
    const link = (await sheet.getByTestId('invite-link').innerText()).trim()
    expect(link).toMatch(/\/helper#t=[0-9a-f]{64}$/)
    await sheet.getByRole('button', { name: 'Done' }).click()
    await expect(card).toContainText('Invite not used yet')

    const helperPage = await (browser as Browser).newPage()
    await helperPage.goto(link)
    await ready(helperPage)
    await expect(helperPage.getByRole('heading', { level: 1 })).toHaveText('You’ve been invited')
    await expect(helperPage).toHaveURL(/\/helper$/) // the token is taken out of the address bar
    await helperPage.getByRole('link', { name: 'I have an account' }).click()
    await helperPage.getByLabel('Email').fill(helper!.email)
    await helperPage.getByLabel(/^Password/).fill(helper!.password)
    await helperPage.getByRole('button', { name: 'Sign in' }).click()
    await expect(helperPage).toHaveURL(/\/helper$/)
    // Two-step sign-in first.
    const two = helperPage.getByTestId('two-step')
    await two.getByRole('button', { name: 'Turn on two-step sign-in' }).click()
    const secret = (await two.getByTestId('totp-secret').innerText()).replace(/\s/g, '')
    await two.getByLabel('I’ve saved my setup key somewhere safe').check()
    await two.getByLabel(/6-digit code the app shows/).fill(totp(secret))
    await two.getByRole('button', { name: 'Turn it on' }).click()
    await helperPage.getByRole('button', { name: 'Accept and view' }).click()
    await expect(helperPage.getByRole('heading', { level: 1 })).toHaveText('Shared by Olive')
    await expect(helperPage.getByTestId('shared-support')).toContainText('Support payment')
    await expect(helperPage.getByRole('heading', { name: 'Shared child costs' })).toBeVisible()
    await expect(helperPage.getByRole('heading', { name: 'What she owns and owes' })).toHaveCount(0)
    if (SHOTS) await helperPage.screenshot({ path: `${SHOTS}/helper-view.png`, fullPage: true })

    // She sees that they joined and looked, then removes them.
    await page.reload()
    await expect(card).toContainText('Can see')
    await expect(card).toContainText('last looked')
    await card.getByRole('button', { name: 'Remove' }).click()
    await page.getByRole('dialog', { name: 'Remove helper' }).getByRole('button', { name: 'Remove' }).click()
    await expect(card).not.toContainText('Hana, legal aid')
    await helperPage.reload()
    await expect(helperPage.getByText('This isn’t shared with you any more.')).toBeVisible()
    await helperPage.close()
  })

  test('Delete my data also deletes her files', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Deletes the account')
    await signIn(page, owner!)
    await expect(page.getByTestId('home-greeting')).toBeVisible()
    await page.goto('/documents')
    await ready(page)
    await page.getByLabel('File').setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: PDF })
    await page.getByRole('button', { name: 'Save document' }).click()
    await expect(page.getByTestId('documents')).toContainText('receipt')
    await page.goto('/profile')
    await ready(page)
    await page.getByRole('button', { name: 'Delete my data' }).click()
    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(page).toHaveURL(/localhost:3100\/$/)
    expect((await admin.auth.admin.getUserById(owner!.id)).data.user).toBeNull()
    expect((await admin.storage.from('documents').list(owner!.id)).data).toEqual([])
    owner = undefined
  })
})
