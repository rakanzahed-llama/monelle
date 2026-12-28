import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.MONA_SHOTS

async function demo(page: Page) {
  await page.goto('/')
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
  await page.getByRole('link', { name: 'See an example first' }).click()
  await expect(page).toHaveURL(/\/home$/)
}
async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-${name}.png` })
}

test('Home explains the headline number and how the week relates to it', async ({ page }, info) => {
  await demo(page)
  await expect(page.getByTestId('left-week')).toBeVisible()
  await page.getByText('How is this worked out?').click()
  const lines = page.locator('details[open]')
  await expect(lines).toContainText('Money coming in$3,000')
  await expect(lines).toContainText('Spending money for the month$700')
  await expect(page.getByText(/what’s left for eating out, clothes, gifts and fun/)).toBeVisible()
  await expect(page.getByText(/not extra money/)).toBeVisible()
  await expect(lines).toContainText('$161.54 a week')
  await page.getByText('How is this worked out?').scrollIntoViewIfNeeded()
  await shot(page, 'home-explained', info.project.name)
})

test('Ask Monelle suggestions never cover the greeting', async ({ page }, info) => {
  await demo(page)
  await page.goto('/ask')
  const greeting = page.getByText(/Ask me about your money in your own words/)
  await expect(greeting).toBeVisible()
  const ideas = page.getByRole('group', { name: 'Questions you can ask' })
  await expect(ideas.getByRole('button')).toHaveCount(5)
  const g = (await greeting.boundingBox())!
  const firstIdea = (await ideas.getByRole('button').first().boundingBox())!
  expect(firstIdea.y).toBeGreaterThanOrEqual(g.y + g.height)
  // The greeting isn't under the message box at the bottom.
  const composer = (await page.getByLabel('Message Monelle').boundingBox())!
  expect(g.y + g.height).toBeLessThan(composer.y)
  await shot(page, 'mona-start', info.project.name)
})

test('Can I afford this? picks a category with one tap', async ({ page }, info) => {
  await demo(page)
  await page.goto('/afford')
  await page.getByRole('button', { name: '$25' }).click()
  await page.getByRole('radio', { name: 'Transport' }).check()
  await expect(page.getByRole('radio', { name: 'Transport' })).toBeChecked()
  await page.getByRole('radio', { name: 'Clothing' }).check()
  await expect(page.getByRole('radio', { name: 'Clothing' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Transport' })).not.toBeChecked()
  await expect(page.getByText('Clothing money left')).toBeVisible()
  await expect(page.getByTestId('afford-source')).toHaveText('Clothing comes out of your spending money.')
  // Groceries have their own money: it says so, and that spending money doesn't move.
  await page.getByRole('radio', { name: 'Groceries' }).check()
  await expect(page.getByTestId('afford-source')).toContainText('Groceries has its own money in your plan')
  await expect(page.getByText(/It comes from your groceries money/)).toBeVisible()
  await expect(page.getByText('· no change').first()).toBeVisible()
  await shot(page, 'afford-chips', info.project.name)
})

test('Can I afford it? opens from Home, My month and More, and Back returns there', async ({ page }) => {
  await demo(page)
  const back = page.getByRole('link', { name: 'Back' })
  const heading = page.getByRole('heading', { level: 1, name: 'Can I afford it?' })
  // Home
  await page.getByRole('main').getByRole('link', { name: 'Can I afford it?' }).first().click()
  await expect(heading).toBeVisible()
  await back.click()
  await expect(page).toHaveURL(/\/home$/)
  // My month
  await page.goto('/budget')
  await page.getByRole('main').getByRole('link', { name: 'Can I afford it?' }).first().click()
  await expect(heading).toBeVisible()
  await back.click()
  await expect(page).toHaveURL(/\/budget$/)
  // More
  await page.goto('/more')
  await page.getByRole('main').getByRole('link', { name: 'Can I afford it?' }).click()
  await expect(heading).toBeVisible()
  await back.click()
  await expect(page).toHaveURL(/\/more$/)
})

test('without children: no children’s costs, and support is called Support payments', async ({ page }, info) => {
  await demo(page)
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Edit' }).first().click()
  await page.getByLabel('Do you have children?').selectOption('no')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/· No children/)).toBeVisible()
  // More (reached by tapping, so the example keeps the change)
  await page.getByRole('main').getByRole('link', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/more$/)
  const more = page.getByTestId('more')
  await expect(more.getByRole('link', { name: 'Support payments' })).toBeVisible()
  await expect(more.getByRole('link', { name: 'Child support' })).toHaveCount(0)
  await more.getByRole('link', { name: 'Agreements with your former partner' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agreements')
  await expect(page.getByTestId('arrangements').getByRole('heading', { name: 'Who pays for what' })).toBeVisible()
  await expect(page.getByTestId('kids-to-add')).toHaveCount(0)
  await shot(page, 'agreements-no-kids', info.project.name)
  await page.waitForTimeout(450) // two taps on Back within 0.4 seconds count as one
  await page.getByRole('main').getByRole('link', { name: 'Back' }).click()
  await page.getByTestId('more').getByRole('link', { name: 'Learn' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Learn')
  await expect(page.getByText('Tracking support payments')).toBeVisible()
  await expect(page.getByText('Splitting child costs fairly')).toHaveCount(0)
})

test('form terms have a circled i that explains them', async ({ page }, info) => {
  await demo(page)
  await page.goto('/money')
  await page.getByRole('button', { name: 'Add a debt' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add a debt' })
  const infoFor = (labelId: string) => sheet.locator(`button[aria-describedby="${labelId}"]`)
  const rate = infoFor('fs_rate-label')
  await expect(rate).toHaveAccessibleName('What does this mean?')
  await expect(rate).toHaveAccessibleDescription('Interest rate %')
  await expect(rate).toHaveAttribute('aria-expanded', 'false')
  await rate.click()
  await expect(rate).toHaveAttribute('aria-expanded', 'true')
  await expect(sheet.getByText(/The yearly cost of borrowing/)).toBeVisible()
  await infoFor('fs_lender-label').click()
  await expect(sheet.getByText(/The bank or company you owe the money to/)).toBeVisible()
  // The field still works by its label.
  await sheet.getByLabel('Interest rate %').fill('19.9')
  await shot(page, 'form-info', info.project.name)
  await rate.click()
  await expect(sheet.getByText(/The yearly cost of borrowing/)).toBeHidden()
  await sheet.getByRole('button', { name: 'Cancel' }).click()

  for (const [open, key] of [
    ['Add income', 'amount'],
    ['Add an account', 'owner'],
  ] as const) {
    await page.getByRole('button', { name: open, exact: true }).click()
    const d = page.getByRole('dialog', { name: open })
    await d.locator(`button[aria-describedby="fs_${key}-label"]`).click()
    await expect(d.locator('[id$="-info"]')).toBeVisible()
    await d.getByRole('button', { name: 'Cancel' }).click()
  }
})

test('child support at a glance on Home, child costs in the plan, and who pays for the kids', async ({ page }, info) => {
  await demo(page)
  // Home: the last months of child support, and what's still owed.
  const card = page.getByTestId('support-card')
  await expect(card.getByRole('listitem')).toHaveCount(5)
  await expect(card.getByRole('listitem').first()).toHaveAttribute('aria-label', /: arrived$/)
  await expect(card.getByTestId('support-owed')).toContainText('Still owed to you: $250.')
  await expect(card.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/child-support')
  await card.scrollIntoViewIfNeeded()
  await shot(page, 'home-support', info.project.name)

  // My month: costs for her children she can add in one tap.
  await page.goto('/budget')
  await page.getByRole('button', { name: 'See or change my plan' }).click()
  const kids = page.getByTestId('kids-costs')
  await expect(kids).toContainText('Costs for your children')
  await kids.getByRole('button', { name: 'Add childcare' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Childcare')
  await page.keyboard.press('Escape')
  const more = page.getByTestId('more-costs')
  await expect(more).toContainText('Other things you might pay for')
  for (const name of ['Add health', 'Add household', 'Add pets', 'Add legal and moving', 'Add streaming and apps', 'Add fun and hobbies'])
    await expect(more.getByRole('button', { name })).toBeVisible()
  await kids.scrollIntoViewIfNeeded()
  await shot(page, 'month-add-costs', info.project.name)

  // Who pays for what: one list. Children's costs she hasn't added sit underneath.
  await page.goto('/agreements')
  const who = page.getByTestId('arrangements')
  await expect(who.getByRole('heading', { name: 'Who pays for what' })).toBeVisible()
  const toAdd = page.getByTestId('kids-to-add')
  await toAdd.getByRole('button', { name: '+ Childcare' }).click()
  await expect(page.getByRole('heading', { name: 'Who pays for childcare?' })).toBeVisible()
  await expect(page.getByLabel('What is it?')).toHaveValue('Childcare')
  await page.getByLabel('Who pays', { exact: true }).selectOption('me')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(who).toContainText('ChildcareYou pay')
  await expect(toAdd.getByRole('button', { name: '+ Childcare' })).toHaveCount(0)
  await who.scrollIntoViewIfNeeded()
  await shot(page, 'who-pays-for-what', info.project.name)
})

test('the strip that keeps the page from showing behind the clock is on every page but the sunrise', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-top-strip]')).toHaveCount(0)
  await demo(page)
  await page.goto('/money')
  await expect(page.locator('[data-top-strip]')).toHaveCount(1)
  // Only iPhones and iPads show it, so elsewhere nothing changes.
  if (!(await page.evaluate(() => CSS.supports('-webkit-touch-callout', 'none')))) await expect(page.locator('[data-top-strip]')).toBeHidden()
})
