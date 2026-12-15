import { describe, expect, it } from 'vitest'
import { FAILURES, failureError } from './failures'
import { CRASHED, REMINDERS_OFF, RESTARTED, buildAlert, type AlertInput, type LoggedError } from './ops-alert'
import { TOO_LONG } from './time-limit'

const now = new Date('2026-12-13T06:00:00Z')
const base: AlertInput = { now, release: 'new', errors: [], aiDay: { questions: 0, cost: 0 }, aiMonthCost: 0, aiDailyLimit: 5, aiMonthlyLimit: 100, aiDailyStop: 20, aiMonthlyStop: 300 }
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000 - 3_600_000).toISOString()
const err = (e: Partial<LoggedError> = {}): LoggedError => ({ at: daysAgo(0), source: 'client', route: '/ask', message: 'TypeError: x is undefined', release: 'new', ...e })
const redraw = (e: Partial<LoggedError> = {}) => err({ message: 'Error: Minified React error #418; visit https://react.dev/errors/418', ...e })
const push = (e: Partial<LoggedError> = {}) => err({ source: 'server', route: 'push', message: 'Error: Push to web.push.apple.com failed with status 400', ...e })
const many = (n: number, e: LoggedError) => Array.from({ length: n }, () => e)
const alert = (errors: LoggedError[], more: Partial<AlertInput> = {}) => buildAlert({ ...base, ...more, errors })

describe('when the alert email is sent', () => {
  it('not on a quiet day', () => {
    expect(alert([], { aiDay: { questions: 4, cost: 0.02 }, aiMonthCost: 3 })).toBeNull()
  })

  it('not for small one-off errors', () => {
    expect(alert([redraw()])).toBeNull()
    expect(alert([redraw(), err(), err({ message: `Error: ${RESTARTED}` })])).toBeNull()
  })

  it('not when a page could not load on a bad connection, even though she saw an error page', () => {
    expect(alert([err({ message: `${CRASHED}Error: ${TOO_LONG}` })])).toBeNull()
    expect(alert([err({ message: `${CRASHED}TypeError: Importing a module script failed.` })])).toBeNull()
  })

  it('for any failure on the server, and for a page that crashed', () => {
    expect(alert([push()])!.subject).toBe('Monelle needs a look: phone reminders')
    const crash = alert([err({ route: '/budget', message: `${CRASHED}TypeError: x is undefined` })])!
    expect(crash.subject).toBe('Monelle needs a look: My month')
    expect(crash.text).toContain('My month: the page showed “Something went wrong” once.')
    expect(crash.text).toContain('Copy this email into Claude Code')
  })

  it('for a small error 5 times in a day, whichever pages it was on', () => {
    expect(alert(many(4, redraw()))).toBeNull()
    expect(alert([...many(4, redraw()), redraw({ route: '/home' })])!.text).toContain('Pages didn’t open cleanly 5 times')
  })

  it('for a small error on 3 of the last 7 days, but only if it also happened today', () => {
    expect(alert([redraw(), redraw({ at: daysAgo(2) })])).toBeNull()
    expect(alert([redraw(), redraw({ at: daysAgo(2) }), redraw({ at: daysAgo(6) })])!.text).toContain('It has happened on 3 of the last 7 days.')
    expect(alert([redraw(), redraw({ at: daysAgo(2) }), redraw({ at: daysAgo(9) })])).toBeNull()
    expect(alert([1, 2, 3].map((d) => redraw({ at: daysAgo(d) })))).toBeNull()
    expect(alert([push({ at: daysAgo(1) })])).toBeNull()
  })

  it('when small errors of different kinds add up to 10', () => {
    const different = (n: number) => Array.from({ length: n }, (_, i) => err({ message: `TypeError: problem ${i}` }))
    expect(alert(different(9))).toBeNull()
    const a = alert(different(10))!
    expect(a.text).toContain('10 small errors of different kinds')
    expect(a.text).not.toContain('You can ignore')
  })

  it('when AI cost is over the limits', () => {
    const a = alert([], { aiDay: { questions: 2, cost: 6 }, aiMonthCost: 120 })!
    expect(a.subject).toBe('Monelle needs a look: AI cost')
    expect(a.text).toContain('Ask Monelle cost $6.00, for 2 questions. That’s over your $5.00 a day alert.')
    expect(a.text).toContain('$120.00 so far this month. That’s over your $100.00 a month alert.')
    expect(a.text).toContain('Ask Monelle stops answering everyone at $20.00 a day or $300.00 a month')
    expect(a.text).not.toContain('It has stopped')
  })

  it('says when Ask Monelle has stopped for everyone', () => {
    expect(alert([], { aiMonthCost: 300 })!.text).toContain('It has stopped answering everyone until the 1st.')
    expect(alert([], { aiDay: { questions: 900, cost: 21 } })!.text).toContain('It may have stopped answering everyone until tomorrow.')
  })
})

describe('what the alert email says', () => {
  it('says it may already be fixed when it all happened before the latest update', () => {
    const a = alert(many(6, push({ release: 'old' })))!
    expect(a.subject).toBe('Monelle: may already be fixed (phone reminders)')
    expect(a.text).toContain('Phone reminders: 6 couldn’t be sent.')
    expect(a.text).toContain('What to do:\nNothing today.')
    expect(alert([push({ release: 'old' }), push()])!.subject).toBe('Monelle needs a look: phone reminders')
  })

  it('mentions small errors only as something to ignore', () => {
    expect(alert([push(), redraw()])!.text).toContain('There was also 1 small one-off error. You can ignore it.')
  })

  it('keeps the subject short', () => {
    const server = ['push', '/api/mona', 'live-bank/fetch', '/api/cron/reminders'].map((route) => push({ route }))
    expect(alert(server)!.subject).toBe('Monelle needs a look: phone reminders, Ask Monelle and 2 more')
  })

  it('never repeats an error’s text or an address a browser sent', () => {
    const secret = 'Ana-owes-rent'
    const a = alert([...many(5, err({ route: `/${secret}`, message: secret })), err({ source: 'server', route: `/${secret}`, message: secret }), err({ route: `/goals/${secret}`, message: CRASHED + secret })])!
    expect(a.text).toContain('Another page: something on the page failed 5 times.')
    expect(a.text).toContain('Goals: the page showed')
    expect(a.subject + a.text).not.toContain(secret)
  })
})

describe('things a person asked for that failed', () => {
  const failed = (what: (typeof FAILURES)[number], error: unknown) => err({ message: String(failureError(what, error)) })

  it('emails for every kind, the first time', () => {
    for (const what of FAILURES) {
      const a = alert([failed(what, { code: '23514' })])
      expect(a?.subject, what).toMatch(/^Monelle needs a look: /)
      expect(a!.text, what).toMatch(/- .+ (once|couldn’t be answered)/)
    }
    expect(alert([failed('save', { code: '23514' })])!.text).toContain('Saving: a change someone made didn’t save once.')
  })

  it('but not for a bad connection', () => {
    expect(alert([failed('save', new TypeError('Failed to fetch')), failed('load', new Error(TOO_LONG))])).toBeNull()
  })

  it('counts the browser and the server together', () => {
    expect(alert([failed('ask', { status: 504 }), err({ source: 'server', route: '/api/mona', message: 'Error: Anthropic 500' })])!.text).toContain('Ask Monelle: 2 questions couldn’t be answered.')
  })

  it('says it plainly when data was not deleted, a bank was not disconnected or reminders are off', () => {
    const server = (route: string, message = 'Error: x') => alert([err({ source: 'server', route, message })])!
    expect(server('old-reports').text).toContain('after 90 days')
    expect(server('ask-cost').text).toContain('the cost of 1 answer couldn’t be recorded')
    expect(server('ask-step').text).toContain('missing something')
    expect(server('delete').text).toContain('some of it may still be here')
    expect(server('live-bank/disconnect').text).toContain('may still be sharing')
    expect(server('/api/cron/reminders', `Error: ${REMINDERS_OFF}`).text).toContain('a setting is missing in Vercel')
  })
})
