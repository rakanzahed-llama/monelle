import { describe, expect, it } from 'vitest'
import { rememberPage, stepsBack } from './back'

const visit = (...pages: [number, string][]) => {
  const seen: (string | undefined)[] = []
  for (const [i, p] of pages) rememberPage(i, p, seen)
  return seen
}

describe('Back goes to the page she was just on', () => {
  it('goes one step back', () => {
    expect(stepsBack(1, visit([0, '/home'], [1, '/plan']))).toBe(-1)
  })
  it('skips jumps within the same page', () => {
    expect(stepsBack(3, visit([0, '/learn'], [1, '/learn/glossary'], [2, '/learn/glossary'], [3, '/learn/glossary']))).toBe(-3)
  })
  it('says when there is nowhere known to go back to', () => {
    expect(stepsBack(0, visit([0, '/plan']))).toBe(0)
    // After a reload in the middle of a visit, earlier steps are unknown.
    expect(stepsBack(4, visit([4, '/plan']))).toBe(0)
  })
  it('never goes through a page outside the app, such as sign-in', () => {
    expect(stepsBack(2, visit([0, '/home'], [2, '/home']))).toBe(0)
  })
  it('copes when the browser gives no place in the history', () => {
    const seen = visit([0, '/home'])
    rememberPage(undefined, '/plan', seen)
    expect(seen).toEqual(['/home'])
    expect(stepsBack(undefined, seen)).toBe(0)
  })
  it('forgets the old way forward after going back', () => {
    expect(stepsBack(2, visit([0, '/home'], [1, '/more'], [2, '/plan'], [1, '/more'], [2, '/more']))).toBe(-2)
  })
})
