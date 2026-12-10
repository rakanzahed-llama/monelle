/** "Can I afford it?" wording: it always says where the money comes from. */
import { describe, expect, it } from 'vitest'
import { verdictText } from './afford-text'
import { affordCheck } from './finance'
import { SARAH_TODAY, sarah } from './fixtures/sarah'

const h = sarah()
const say = (amount: number, id: string) => {
  const c = h.categories.find((x) => x.id === id)!
  const r = affordCheck(h, SARAH_TODAY, amount, id)
  return { r, v: verdictText(r, c.name, c.monthlyLimit, c.bucket === 'variable') }
}

describe('Can I afford it? wording', () => {
  it('groceries within their own money: spending money doesn’t change, and it says so', () => {
    const { r, v } = say(50, 'groc')
    expect(r.flexibleHit).toBe(0)
    expect(v.title).toBe('Yes, you can.')
    expect(v.body).toMatch(/^It comes from your groceries money, which has \$[\d,.]+ left this month\. Your spending money doesn’t change/)
  })

  it('groceries past their own money: says how much comes from each', () => {
    const { r, v } = say(5000, 'groc')
    const left = r.category.before
    expect(r.flexibleHit).toBe(5000 - left)
    // Too much for this month's spending money, so it dips into savings instead.
    expect(v.title).toBe('This would dip into savings')
    const { r: r2, v: v2 } = say(left + 20, 'groc')
    expect(r2.verdict).toBe('over_category')
    expect(v2.body).toContain('comes from your groceries money, which is all that’s left this month. The other $20 comes out of your spending money')
  })

  it('dining out comes out of spending money', () => {
    const { v } = say(10, 'dine')
    expect(v.body).toMatch(/^It comes out of your spending money\./)
  })
})
