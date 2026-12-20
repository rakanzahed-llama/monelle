import { describe, expect, it } from 'vitest'
import { discreetScript, neutralText } from './discreet'

describe('discreet mode: the name on screen', () => {
  it('keeps sentences readable', () => {
    expect(neutralText('Ask Monelle about it')).toBe('Ask the assistant about it')
    expect(neutralText('Ask Monelle to help you write it')).toBe('Ask the assistant to help you write it')
    expect(neutralText('No conversations yet. Ask Monelle something to start one.')).toBe('No conversations yet. Ask the assistant something to start one.')
    expect(neutralText('You can ask Monelle too.')).toBe('You can ask the assistant too.')
    expect(neutralText('27 of 30 free Ask Monelle questions left')).toBe('27 of 30 free Assistant questions left')
    expect(neutralText('Ask Monelle')).toBe('Assistant')
    expect(neutralText('About Monelle Plus')).toBe('About Plus')
    expect(neutralText('Monelle’s numbers')).toBe('Notes’ numbers')
    expect(neutralText('Tap Exit. Monelle closes, and Monelle never moves money.')).toBe('Tap Exit. Notes closes, and Notes never moves money.')
  })

  it('never leaves the name behind', () => {
    for (const t of ['Ask Monelle', 'Monelle Plus', 'In Monelle', 'Monelle’s', "Monelle's", 'MonelleMonelle', 'Ask Monelle anything']) expect(neutralText(t)).not.toContain('Monelle')
  })

  it('leaves the web address alone', () => {
    expect(neutralText('monelle.app')).toBe('monelle.app')
  })

  it('the page script is valid and carries the same swaps', () => {
    expect(() => new Function(discreetScript)).not.toThrow()
    expect(discreetScript).toContain('Ask the assistant ')
  })
})
