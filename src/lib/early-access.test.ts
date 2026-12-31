import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain script, run by hand
import { inviteEmail } from '../../scripts/invite-email.mjs'
import { INVITE_TOKEN } from './early-access'

describe('the invitation email', () => {
  const token = randomBytes(32).toString('base64url')
  const mail = inviteEmail(token) as { subject: string; text: string; html: string }
  it('has a neutral subject: someone else may see her inbox', () => {
    expect(mail.subject).not.toMatch(/monelle|money|budget|divorce|separat|partner|account|\$|!/i)
  })
  it('links to her account and to leaving the list, with a token both pages accept', () => {
    expect(token).toMatch(INVITE_TOKEN)
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain(`https://monelle.app/signup?invite=${token}`)
      expect(body).toContain(`https://monelle.app/early-access?leave=${token}`)
    }
  })
})
