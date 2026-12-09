import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.MONA_SHOTS

async function ready(page: Page) {
  await page.locator('html[data-ready]').waitFor({ state: 'attached' })
}

async function spend(page: Page, amount: string) {
  await page.getByRole('button', { name: 'I spent something' }).first().click()
  await page.getByLabel('How much?').fill(amount)
  await page.getByRole('radio', { name: 'Dining out' }).check()
  await page.getByRole('button', { name: 'Add it' }).click()
}

test('Home and My month say plainly when money is almost used, all used or over, and why', async ({ page }, info) => {
  const p = info.project.name
  await page.goto('/')
  await ready(page)
  await page.getByRole('link', { name: 'See an example first' }).click()
  await expect(page).toHaveURL(/\/home$/)
  await ready(page)

  const card = page.getByTestId('spend-card')
  await expect(card).not.toContainText('Almost used')
  await expect(page.getByTestId('what-happened')).toHaveCount(0)

  // Spend well past the month's money: no negative "You can still spend".
  await spend(page, '2000')
  await expect(page.getByTestId('spend-label')).toContainText('spending money ran over by')
  await expect(card).toContainText('Over this month')
  await expect(page.getByTestId('left-week')).not.toContainText('−')
  await expect(page.getByTestId('left-week')).not.toContainText('-')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This month ran over. Here’s what happened.')
  const why = page.getByTestId('what-happened')
  await expect(why).toContainText('Dining out')
  await expect(why).toContainText('over')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${p}-home-over.png`, fullPage: true })

  await why.getByRole('link', { name: 'See what happened' }).click()
  await expect(page).toHaveURL(/\/budget#what-happened$/)
  const hero = page.getByTestId('month-hero')
  await expect(hero).toContainText('This month ran over by')
  await expect(page.getByTestId('month-left')).not.toContainText('-')
  await expect(page.getByTestId('what-happened')).toContainText('Biggest payments this month')
  await expect(page.getByTestId('what-happened')).toContainText('$2,000')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${p}-month-over.png`, fullPage: true })
})
