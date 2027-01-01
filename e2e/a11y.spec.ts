import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { invited } from './invited'

/**
 * Automatic accessibility check (axe) on the public pages and every main screen, using the
 * example household. Catches missing labels, low contrast, buttons without names, links told
 * apart by colour alone and similar. It can't judge everything: a person with a screen reader still should.
 */
const PUBLIC = ['/', '/login', '/early-access', '/forgot-password', '/privacy', '/terms', '/support']
const SIGNED_IN = ['/home', '/budget', '/afford', '/week', '/plan', '/goals', '/more', '/money', '/bank', '/child-support', '/agreements', '/big-sum', '/checklist', '/credit', '/learn', '/ask', '/profile']

async function check(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  // A readable summary on failure: which rule, how serious, and where.
  const summary = violations.map((v) => `${v.impact} · ${v.id}: ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n    ')}`)
  expect(summary, `${path}\n  ${summary.join('\n  ')}`).toEqual([])
}

test.describe('accessibility', () => {
  for (const path of PUBLIC) test(`public page ${path}`, async ({ page }) => check(page, path))
  test('public page /signup', async ({ page }) => invited((signup) => check(page, signup)))

  for (const path of SIGNED_IN) {
    test(`example household ${path}`, async ({ page }) => {
      await page.goto('/demo')
      await expect(page.getByTestId('home-greeting')).toBeVisible()
      await check(page, path)
    })
  }
})
