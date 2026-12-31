/**
 * The daily "something needs a look" email for whoever runs Monelle (not for users).
 * Pure: takes the error log and AI use, returns the email, or null when nothing needs them.
 *
 * It comes only for a real failure, a small problem that keeps happening, or high AI cost. Small
 * one-off errors stay in the log. It says in plain words what happened and what to do, and only ever
 * contains counts, Monelle's own page names and dollar totals for AI: never a user id, an error's
 * text, an address a browser sent us, or anything else about a person.
 */
import { isConnection, readFailure, type Failure } from './failures'

/** Put in front of an error when she saw "Something went wrong" instead of the page. */
export const CRASHED = 'Page crashed: '
/** The page reloaded itself because it couldn't start (start-guard.ts). */
export const RESTARTED = 'Page did not start and was reloaded'

/** Logged when someone has reminders on but the server's settings for sending them are missing. */
export const REMINDERS_OFF = 'Reminder settings are missing'

/** A small problem is worth an email when it happens this often in a day... */
export const OFTEN = 5
/** ...or on this many of the last 7 days. */
export const DAYS_IN_WEEK = 3
/** ...or when small errors of any kind add up to this many in a day. */
export const MANY = 10

export interface LoggedError {
  at: string
  source: 'client' | 'server'
  route: string | null
  message: string
  /** The version of Monelle it happened in. */
  release: string | null
}

export interface AlertInput {
  now: Date
  /** The version running now. */
  release: string
  /** Error reports from the last 7 days. */
  errors: LoggedError[]
  /** Ask Monelle questions in the last 24 hours, and what they cost in US dollars. */
  aiDay: { questions: number; cost: number }
  /** Ask Monelle cost so far this calendar month (UTC), in US dollars. */
  aiMonthCost: number
  /** Send an alert when a day's AI cost is above this. */
  aiDailyLimit: number
  /** Send an alert when the month's AI cost is above this. */
  aiMonthlyLimit: number
  /** Ask Monelle stops answering everyone at this cost a day (UTC) and a month: MONA_APP_*_CAP_USD. */
  aiDailyStop: number
  aiMonthlyStop: number
}

export interface AlertEmail {
  subject: string
  text: string
}

/** One thing that went wrong: `name` goes in the subject, `say` is the line in the email. */
interface Kind {
  key: string
  name: string
  say: (n: number) => string
  small: boolean
}

const DAY = 24 * 60 * 60 * 1000
const usd = (n: number) => `$${n.toFixed(2)}`
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

const PAGES: Record<string, string> = {
  '/': 'The welcome page',
  '/home': 'Home',
  '/budget': 'My month',
  '/ask': 'Ask Monelle',
  '/goals': 'Goals',
  '/more': 'More',
  '/afford': 'Can I afford it?',
  '/week': 'The weekly check-in',
  '/bank': 'Bank payments',
  '/money': 'What’s mine',
  '/big-sum': 'A big sum of money',
  '/child-support': 'Support payments',
  '/agreements': 'Agreements',
  '/plan': 'Plan ahead',
  '/documents': 'Documents',
  '/path': 'Your next steps',
  '/checklist': 'The to-do list',
  '/learn': 'Learn',
  '/credit': 'Credit report check',
  '/profile': 'Profile',
  '/onboarding': 'Setup',
  '/login': 'Sign in',
  '/signup': 'Create your account',
  '/early-access': 'The early access page',
  '/verify': 'The sign-in code page',
  '/forgot-password': 'Forgot your password',
  '/reset-password': 'Choose a new password',
  '/shared': 'A helper’s shared page',
}

/** Our own name for a page. The address comes from a browser, so one we don't know is never repeated. */
function pageName(route: string | null): string {
  const path = (route ?? '').replace(/(.)\/+$/, '$1')
  return PAGES[path] ?? PAGES[`/${path.split('/')[1] ?? ''}`] ?? 'Another page'
}

const real = (key: string, name: string, say: Kind['say']): Kind => ({ key: `real ${key}`, name, say, small: false })

/** Something a person asked for that failed on our side, whether the browser or the server noticed. */
const FAILED: Record<Failure, Kind> = {
  delete: real('delete', 'Delete my data', (n) => `Delete my data: it didn’t finish ${times(n)}. Someone asked us to delete everything, and some of it may still be here.`),
  setup: real('setup', 'setup', (n) => `Setup: someone’s answers couldn’t be saved ${times(n)}, so they couldn’t start.`),
  save: real('save', 'saving', (n) => `Saving: a change someone made didn’t save ${times(n)}.`),
  load: real('load', 'pages not loading', (n) => `Pages: someone’s information couldn’t be loaded ${times(n)}.`),
  documents: real('documents', 'Documents', (n) => `Documents: adding, opening or deleting a file failed ${times(n)}.`),
  files: real('files', 'PDFs and downloads', (n) => `PDFs and downloads: a file couldn’t be made ${times(n)}.`),
  helpers: real('helpers', 'trusted helpers', (n) => `Trusted helpers: inviting, changing or removing a helper failed ${times(n)}.`),
  plus: real('plus', 'Plus codes', (n) => `Plus codes: a code couldn’t be used ${times(n)}.`),
  reminders: real('reminder settings', 'reminder settings', (n) => `Turning reminders on or off, or testing them, failed ${times(n)}.`),
  bank: real('bank', 'bank connections', (n) => `Bank connections: something failed ${times(n)}.`),
  'two-step': real('two-step', 'two-step sign-in', (n) => `Two-step sign-in: turning it on or off failed ${times(n)}.`),
  'sign-in': real('sign-in', 'signing in', (n) => `Signing in, making an account or a password email failed ${times(n)}.`),
  ask: real('ask', 'Ask Monelle', (n) => `Ask Monelle: ${n} question${n === 1 ? '' : 's'} couldn’t be answered.`),
}

/** Errors logged by the server. A new `logServerError` place needs a plain name here. */
function serverKind(route: string, message: string): Kind {
  if (route === 'push') return real('push', 'phone reminders', (n) => `Phone reminders: ${n} couldn’t be sent.`)
  if (route === '/api/cron/reminders' && message.includes(REMINDERS_OFF)) return real('reminders off', 'phone reminders', () => 'Phone reminders: none are going out, because a setting is missing in Vercel.')
  if (route === '/api/cron/reminders') return real('reminders', 'the daily reminders', (n) => `The daily reminders: something failed ${times(n)} while they were going out.`)
  if (route === '/api/mona') return FAILED.ask
  if (route === 'ask-document') return real('ask-document', 'asking about a document', (n) => `Ask Monelle: a document couldn’t be read ${times(n)}.`)
  if (route === 'ask-step') return real('ask-step', 'Ask Monelle', (n) => `Ask Monelle: a step inside an answer failed ${times(n)}, so the answer may have been missing something.`)
  if (route === 'ask-cost') return real('ask-cost', 'Ask Monelle’s cost', (n) => `Ask Monelle: the cost of ${n} answer${n === 1 ? '' : 's'} couldn’t be recorded, so the real cost is a little higher than we count.`)
  if (route === 'old-reports') return real('old-reports', 'old error reports', () => 'Old error reports couldn’t be deleted. Our privacy page says they go after 90 days.')
  if (route === 'live-bank/disconnect') return real('bank disconnect', 'disconnecting a bank', (n) => `Disconnecting a bank failed ${times(n)}. The bank may still be sharing someone’s information.`)
  if (route.startsWith('live-bank/')) return FAILED.bank
  if (route === 'early-access') return real('early-access', 'the early access list', (n) => `The early access list: joining, leaving or checking an invitation failed ${times(n)}.`)
  if (route === '/api/cron/alerts') return real('alerts', 'this daily email', (n) => `This daily email: it couldn’t be sent ${times(n)}.`)
  if (route === 'delete' || route === 'setup' || route === 'reminders' || route === 'sign-in') return FAILED[route]
  return real('other', 'the server', (n) => `Monelle’s server: something failed ${times(n)}.`)
}

/** Her connection dropped, or Monelle was updated while she had it open. Trying again fixes it. */
const CONNECTION: Kind = { key: 'connection', name: 'reaching Monelle', say: (n) => `Monelle couldn’t be reached ${times(n)}, because of a bad connection or because it had just been updated.`, small: true }

function kindOf(e: LoggedError): Kind {
  if (e.source === 'server') return serverKind(e.route ?? '', e.message)

  const failure = readFailure(e.message)
  if (failure) return failure.connection ? CONNECTION : FAILED[failure.what]
  const page = pageName(e.route)
  if (isConnection({ message: e.message })) return CONNECTION
  if (e.message.startsWith(CRASHED)) return { key: `crash ${page}`, name: page, say: (n) => `${page}: the page showed “Something went wrong” ${times(n)}.`, small: false }
  if (e.message.includes(RESTARTED)) return { key: 'restart', name: 'pages not starting', say: (n) => `Pages didn’t start ${times(n)}, and reloaded themselves.`, small: true }
  // React drew the page again by itself.
  if (/React error #(418|423|425)\b|hydrat/i.test(e.message)) return { key: 'redraw', name: 'pages redrawing', say: (n) => `Pages didn’t open cleanly ${times(n)}, and redrew themselves.`, small: true }
  return { key: `other ${page} ${e.message}`, name: page, say: (n) => `${page}: something on the page failed ${times(n)}.`, small: true }
}

interface Problem {
  kind: Kind
  /** How many in the last 24 hours. */
  today: number
  /** On how many of the last 7 days. */
  days: number
  /** Every one today was in a version of Monelle that has since been replaced. */
  old: boolean
}

function problemsToday(a: AlertInput): Problem[] {
  const groups = new Map<string, { kind: Kind; today: LoggedError[]; days: Set<number> }>()
  for (const e of a.errors) {
    const daysAgo = Math.max(0, Math.floor((a.now.getTime() - Date.parse(e.at)) / DAY))
    if (daysAgo >= 7) continue
    const kind = kindOf(e)
    const g = groups.get(kind.key) ?? { kind, today: [], days: new Set<number>() }
    groups.set(kind.key, g)
    g.days.add(daysAgo)
    if (daysAgo === 0) g.today.push(e)
  }
  return [...groups.values()]
    .filter((g) => g.today.length > 0)
    .map((g) => ({ kind: g.kind, today: g.today.length, days: g.days.size, old: g.today.every((e) => !!e.release && e.release !== a.release) }))
    .sort((x, y) => Number(x.kind.small) - Number(y.kind.small) || y.today - x.today)
}

/** The daily check that the log can be written to. It's deleted straight away, and never counts as an error. */
export const LOG_CHECK = 'Daily check that the error log works'

const ASK_CLAUDE = 'Copy this email into Claude Code and ask it to look into it. You don’t need to look anything up yourself.'

/** When the error log itself can't be read or written: we don't know what else went wrong, so say so. */
export function logBrokenAlert(code: string): AlertEmail {
  return {
    subject: 'Monelle needs a look: the error log',
    text: [
      'What happened:',
      '- The daily check of the error log failed. Until it works again, you won’t hear about other problems.',
      '',
      'What to do:',
      'First open monelle.app and sign in. If that doesn’t work either, the database is probably down: look at status.supabase.com.',
      ASK_CLAUDE,
      '',
      `For Claude Code: error_reports or ai_usage in Supabase could not be read or written (${code}).`,
    ].join('\n'),
  }
}

export function buildAlert(a: AlertInput): AlertEmail | null {
  const all = problemsToday(a)
  const needsLook = all.filter((p) => !p.kind.small || p.today >= OFTEN || p.days >= DAYS_IN_WEEK)
  const rest = all.filter((p) => !needsLook.includes(p)).reduce((t, p) => t + p.today, 0)
  const pileUp = rest >= MANY
  const overDay = a.aiDay.cost > a.aiDailyLimit
  const overMonth = a.aiMonthCost > a.aiMonthlyLimit
  const broken = needsLook.length > 0 || pileUp
  const costly = overDay || overMonth
  if (!broken && !costly) return null

  const lines = ['What happened in the last 24 hours:']
  for (const p of needsLook) lines.push(`- ${p.kind.say(p.today)}${p.days >= DAYS_IN_WEEK ? ` It has happened on ${p.days} of the last 7 days.` : ''}`)
  if (pileUp) lines.push(`- ${rest} small errors of different kinds. That’s more than usual.`)
  if (overDay) lines.push(`- Ask Monelle cost ${usd(a.aiDay.cost)}, for ${a.aiDay.questions} question${a.aiDay.questions === 1 ? '' : 's'}. That’s over your ${usd(a.aiDailyLimit)} a day alert.`)
  if (overMonth) lines.push(`- Ask Monelle has cost ${usd(a.aiMonthCost)} so far this month. That’s over your ${usd(a.aiMonthlyLimit)} a month alert.`)

  // Already replaced by a newer version: most likely this is what the update fixed.
  const maybeFixed = broken && !pileUp && needsLook.every((p) => p.old)
  lines.push('', 'What to do:')
  if (maybeFixed) lines.push(`Nothing today. This happened before Monelle’s latest update, so it may already be fixed. If tomorrow’s email says the same thing, copy it into Claude Code and ask it to look into it.`)
  else if (broken) lines.push(ASK_CLAUDE)
  if (costly) {
    lines.push(`${broken ? 'About the cost: if' : 'If'} more people are using Monelle, this can be normal. If you didn’t expect it, copy this email into Claude Code and ask why.`)
    const stopped = a.aiMonthCost >= a.aiMonthlyStop ? 'It has stopped answering everyone until the 1st.' : a.aiDay.cost >= a.aiDailyStop ? 'It may have stopped answering everyone until tomorrow.' : null
    lines.push(
      `Ask Monelle stops answering everyone at ${usd(a.aiDailyStop)} a day or ${usd(a.aiMonthlyStop)} a month, and the rest of Monelle keeps working.${stopped ? ` ${stopped}` : ''} To change these, open Vercel, then your project, Settings, Environment Variables: MONA_APP_DAILY_CAP_USD and MONA_APP_MONTHLY_CAP_USD.`,
    )
  }

  if (rest && !pileUp) lines.push('', `There ${rest === 1 ? 'was also 1 small one-off error' : `were also ${rest} small one-off errors`}. You can ignore ${rest === 1 ? 'it' : 'them'}.`)
  lines.push('', `For Claude Code: see error_reports and ai_usage in Supabase, 24 hours up to ${a.now.toISOString().slice(0, 16).replace('T', ' ')} UTC.`)
  lines.push('This email never includes anything a user wrote or entered.')

  const names = [...new Set([...needsLook.map((p) => p.kind.name), ...(pileUp ? ['more small errors than usual'] : []), ...(costly ? ['AI cost'] : [])])]
  const what = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ')
  return { subject: maybeFixed && !costly ? `Monelle: may already be fixed (${what})` : `Monelle needs a look: ${what}`, text: lines.join('\n') }
}
