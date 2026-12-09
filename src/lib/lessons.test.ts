import { describe, expect, it } from 'vitest'
import { ALL_LESSONS, LESSON_GROUPS, findLesson, readingMinutes } from './lessons'

describe('Learn articles', () => {
  it('has 21 lessons in 5 groups, each with its own address', () => {
    expect(LESSON_GROUPS).toHaveLength(5)
    expect(ALL_LESSONS).toHaveLength(21)
    const slugs = ALL_LESSONS.map((l) => l.slug)
    expect(new Set(slugs).size).toBe(21)
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/)
  })

  it('keeps every article short, concrete and in Monelle’s voice', () => {
    for (const l of ALL_LESSONS) {
      const words = l.article.split(/\s+/).length
      expect(words, l.title).toBeGreaterThan(120)
      expect(words, l.title).toBeLessThan(330)
      expect(l.article, l.title).toContain('**In Monelle:**')
      expect(l.article, `${l.title} has no exclamation marks`).not.toMatch(/!/)
      expect(readingMinutes(l.article)).toBeGreaterThanOrEqual(1)
    }
  })

  it('finds a lesson and the next one to read', () => {
    expect(findLesson('your-first-solo-budget')).toMatchObject({ group: 'Budgeting on one income', next: { slug: 'fixed-versus-variable-costs' } })
    expect(findLesson('your-emergency-fund-explained')?.next?.slug).toBe('before-you-decide')
    expect(findLesson('choosing-an-adviser')?.next).toBeNull()
    expect(findLesson('nope')).toBeNull()
  })
})
