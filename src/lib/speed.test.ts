import { describe, expect, it } from 'vitest'
import { anonymousPage, pageRoute } from './speed'

describe('Speed Insights only learns which page', () => {
  it('drops ids, search and #', () => {
    expect(anonymousPage('https://monelle.app/shared/7a1c2b3d-0000-4abc-8def-1234567890ab?x=1#top')).toBe('https://monelle.app/shared/:id')
    expect(anonymousPage('https://monelle.app/goals/123')).toBe('https://monelle.app/goals/:id')
    expect(anonymousPage('https://monelle.app/login?next=%2Fbudget')).toBe('https://monelle.app/login')
  })
  it('keeps plain page names', () => {
    expect(anonymousPage('https://monelle.app/learn/emergency-fund')).toBe('https://monelle.app/learn/emergency-fund')
    expect(anonymousPage('https://monelle.app/')).toBe('https://monelle.app/')
  })
})

describe('page names for Speed Insights', () => {
  it('leaves out layouts and shows changing parts as :name', () => {
    expect(pageRoute('/_app/goals/$id')).toBe('/goals/:id')
    expect(pageRoute('/_app/home')).toBe('/home')
    expect(pageRoute('/')).toBe('/')
    expect(pageRoute('/_app/learn/$slug')).toBe('/learn/:slug')
    expect(pageRoute('/$')).toBe('/:path')
  })
  it('gives nothing when the page is not known yet', () => {
    expect(pageRoute(undefined)).toBeNull()
    expect(pageRoute('__root__')).toBeNull()
  })
})
