import { describe, expect, it } from 'vitest'
import { isMissingFile } from './missing-file'

describe('isMissingFile', () => {
  it('knows each browser’s words for a file of the app that is gone', () => {
    expect(isMissingFile(new TypeError('Failed to fetch dynamically imported module: https://monelle.app/assets/goals-Ab1.js'))).toBe(true)
    expect(isMissingFile(new TypeError('error loading dynamically imported module: https://monelle.app/assets/x.js'))).toBe(true)
    expect(isMissingFile(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isMissingFile(new Error('Unable to preload CSS for /assets/app-1.css'))).toBe(true)
  })
  it('leaves other errors to the error screen', () => {
    expect(isMissingFile(new TypeError('Failed to fetch'))).toBe(false)
    expect(isMissingFile(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isMissingFile(null)).toBe(false)
  })
})
