import { describe, expect, it } from 'vitest'
import { REASON, detectColumns, parseCsv, parseDate, parseMoney, readStatement, ruleFor, suggest, titleCase, vendorKey, type SuggestContext } from './bank'

const TODAY = '2026-11-18'

describe('CSV', () => {
  it('handles quotes, doubled quotes, CRLF and a byte-order mark', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ])
  })

  it('detects semicolon files', () => {
    expect(parseCsv('Date;Description;Amount\n2026-11-02;Cafe;-4,50')).toEqual([
      ['Date', 'Description', 'Amount'],
      ['2026-11-02', 'Cafe', '-4,50'],
    ])
  })

  it('finds the columns, or says it can’t', () => {
    expect(detectColumns(['Posted Date', 'Payee', 'Amount', 'Balance'])).toMatchObject({ date: 0, description: 1, amount: 2 })
    expect(detectColumns(['Date', 'Narrative', 'Debit', 'Credit'])).toMatchObject({ debit: 2, credit: 3, amount: -1 })
    expect(detectColumns(['When', 'What'])).toBeNull()
  })

  it('reads money in every common shape', () => {
    expect(parseMoney('$1,234.50')).toBe(1234.5)
    expect(parseMoney('(12.00)')).toBe(-12)
    expect(parseMoney('-3')).toBe(-3)
    expect(parseMoney('-$41.20')).toBe(-41.2)
    expect(parseMoney('12.00-')).toBe(-12)
    expect(parseMoney('')).toBeNaN()
  })

  it('reads dates', () => {
    expect(parseDate('2026-11-03', false)).toBe('2026-11-03')
    expect(parseDate('11/03/2026', false)).toBe('2026-11-03')
    expect(parseDate('03/11/2026', true)).toBe('2026-11-03')
    expect(parseDate('3 Nov 2026', false)).toBe('2026-11-03')
    expect(parseDate('02/30/2026', false)).toBeNull()
    expect(parseDate('soon', false)).toBeNull()
  })
})

describe('readStatement', () => {
  it('keeps only this month, flips the sign when spending is negative, and counts what it left out', () => {
    const csv = 'Date,Description,Amount\n2026-11-02,Fresh Market #214,-41.20\n2026-11-03,Payroll,2400\n2026-10-30,Old thing,-9\n2026-11-25,Future,-5\nbad,Row,-1'
    const r = readStatement(csv, 'nov.csv', TODAY)
    expect(r).toMatchObject({ ok: true, outsideMonth: 2, unreadable: 1 })
    if (!r.ok) return
    expect(r.rows.map((x) => [x.description, x.amount, x.postedOn])).toEqual([
      ['Fresh Market #214', 41.2, '2026-11-02'],
      ['Payroll', -2400, '2026-11-03'],
    ])
    expect(r.rows[0]!.accountName).toBe('nov.csv')
  })

  it('treats positive amounts as spending when the file has no negatives', () => {
    const r = readStatement('Date,Merchant,Amount\n11/02/2026,Cafe,6.40', 'x.csv', TODAY)
    expect(r.ok && r.rows[0]!.amount).toBe(6.4)
  })

  it('reads separate debit and credit columns, day-first dates', () => {
    const r = readStatement('Date,Details,Debit,Credit\n13/11/2026,Bus fare,2.75,\n05/11/2026,Refund,,12.99', 'x.csv', TODAY)
    expect(r.ok && r.rows.map((x) => [x.postedOn, x.amount])).toEqual([
      ['2026-11-13', 2.75],
      ['2026-11-05', -12.99],
    ])
  })

  it('gives identical rows different ids, so two coffees on one day both count', () => {
    const r = readStatement('Date,Description,Amount\n2026-11-02,Cafe,-4\n2026-11-02,Cafe,-4', 'x.csv', TODAY)
    expect(r.ok && new Set(r.rows.map((x) => x.externalId)).size).toBe(2)
    // ...and re-uploading the same file produces the same ids.
    const again = readStatement('Date,Description,Amount\n2026-11-02,Cafe,-4\n2026-11-02,Cafe,-4', 'x.csv', TODAY)
    expect(again.ok && r.ok && again.rows.map((x) => x.externalId)).toEqual(r.ok && r.rows.map((x) => x.externalId))
  })

  it('explains a file it can’t read', () => {
    expect(readStatement('When,What\n1,2', 'x.csv', TODAY)).toEqual({ ok: false, reason: 'columns', found: ['When', 'What'] })
    expect(readStatement('', 'x.csv', TODAY)).toMatchObject({ ok: false, reason: 'empty' })
  })
})

describe('vendors', () => {
  it('finds the vendor and shows it in Title Case', () => {
    expect(vendorKey('Fresh Market #214')).toBe('fresh market')
    expect(vendorKey('SQ *CORNER CAFE 0421')).toBe('corner cafe')
    expect(vendorKey('POS PURCHASE Shell Oil 5521')).toBe('shell oil')
    expect(vendorKey('Netflix.com')).toBe('netflix.com')
    expect(vendorKey('Venmo payment to M. Reyes')).toBe('venmo')
    expect(vendorKey('Transfer to Emergency savings')).toBe('transfer')
    expect(titleCase('fresh market')).toBe('Fresh Market')
  })

  it('prefers the most specific rule', () => {
    const rules = [
      { id: '1', matchText: 'amazon', action: 'categorize' as const, categoryId: 'other' },
      { id: '2', matchText: 'amazon fresh', action: 'categorize' as const, categoryId: 'groc' },
    ]
    expect(ruleFor(rules, 'AMAZON FRESH 123', 'categorize')?.id).toBe('2')
    expect(ruleFor(rules, 'Amazon Marketplace', 'categorize')?.id).toBe('1')
    expect(ruleFor(rules, 'Amazon', 'skip')).toBeUndefined()
  })
})

describe('suggestions', () => {
  const ctx: SuggestContext = {
    categories: [
      { id: 'rent', name: 'Rent or mortgage', bucket: 'fixed' },
      { id: 'groc', name: 'Groceries', bucket: 'variable' },
      { id: 'trans', name: 'Transport', bucket: 'variable' },
      { id: 'dine', name: 'Dining out', bucket: 'flexible' },
      { id: 'other', name: 'Gifts & other', bucket: 'flexible' },
    ],
    rules: [],
    logged: [{ amount: 34, spentOn: '2026-11-06' }],
  }
  const s = (description: string, amount = 10, postedOn = '2026-11-10', c: SuggestContext = ctx) => suggest({ description, amount, postedOn }, c)

  it('puts uniforms and diapers in the kids’ costs category, and treats childcare as a bill', () => {
    const kids: SuggestContext = {
      ...ctx,
      categories: [...ctx.categories, { id: 'care', name: 'Childcare', bucket: 'fixed' }, { id: 'kids', name: 'School and kids’ clothes', bucket: 'variable' }],
    }
    expect(s('Lakeside School Uniform Shop', 45, '2026-11-10', kids).categoryId).toBe('kids')
    expect(s('PAMPERS ONLINE', 30, '2026-11-10', kids).categoryId).toBe('kids')
    expect(s('Little Stars Childcare', 400, '2026-11-10', kids)).toMatchObject({ skip: true, reason: REASON.bill })
  })

  it('suggests health, pets, legal and moving, household, and fun and hobbies when she has them', () => {
    const more: SuggestContext = {
      ...ctx,
      categories: [
        ...ctx.categories,
        { id: 'health', name: 'Health', bucket: 'variable' },
        { id: 'pets', name: 'Pets', bucket: 'variable' },
        { id: 'legal', name: 'Legal and moving', bucket: 'variable' },
        { id: 'home', name: 'Household', bucket: 'variable' },
        { id: 'fun', name: 'Fun and hobbies', bucket: 'flexible' },
      ],
    }
    const cat = (d: string) => s(d, 25, '2026-11-10', more).categoryId
    expect(cat('Main Street Pharmacy')).toBe('health')
    expect(cat('Bright Smile Dental')).toBe('health')
    expect(cat('PETSMART #212')).toBe('pets')
    expect(cat('Hart & Cole Law Office')).toBe('legal')
    expect(cat('Public Storage 0381')).toBe('legal')
    expect(cat('The Home Depot')).toBe('home')
    expect(cat('AMC Theatres')).toBe('fun')
    // Without those categories, nothing changes.
    expect(s('Main Street Pharmacy').categoryId).toBe('other')
  })

  it('suggests skipping money in, transfers, bills and likely duplicates, with a reason', () => {
    expect(s('Payroll Riverside', -2400)).toMatchObject({ skip: true, reason: REASON.moneyIn })
    expect(s('Transfer to Emergency savings', 150)).toMatchObject({ skip: true, reason: REASON.transfer })
    expect(s('Harbor Property Mgmt rent', 900)).toMatchObject({ skip: true, reason: REASON.bill })
    expect(s('Netflix', 15.49)).toMatchObject({ skip: true, reason: REASON.bill })
    expect(s('Lunch with Maya', 34, '2026-11-06')).toMatchObject({ skip: true, reason: REASON.duplicate })
  })

  it('suggests a category for spending', () => {
    expect(s('Fresh Market #214')).toMatchObject({ skip: false, categoryId: 'groc', reason: null, known: false })
    expect(s('Shell Oil 5521')).toMatchObject({ categoryId: 'trans' })
    expect(s('Luigi’s Trattoria')).toMatchObject({ categoryId: 'dine' })
    expect(s('Something unusual')).toMatchObject({ categoryId: 'other' })
  })

  it('follows her rules: skip goes straight to Skipped, include remembers the category', () => {
    const withRules: SuggestContext = {
      ...ctx,
      rules: [
        { id: 'r1', matchText: 'venmo', action: 'skip', categoryId: null },
        { id: 'r2', matchText: 'corner cafe', action: 'categorize', categoryId: 'other' },
        { id: 'r3', matchText: 'netflix', action: 'categorize', categoryId: 'dine' },
      ],
    }
    expect(s('Venmo payment to M. Reyes', 40, undefined, withRules)).toMatchObject({ skip: true, skippedByRule: true, reason: 'Payments to this place are always skipped.' })
    expect(s('Corner Cafe', 9.5, undefined, withRules)).toMatchObject({ skip: false, categoryId: 'other', known: true })
    // Her own categorize rule beats the "looks like a bill" guess.
    expect(s('Netflix', 15.49, undefined, withRules)).toMatchObject({ skip: false, categoryId: 'dine', known: true })
  })

  it('ignores a rule pointing at a fixed or removed category', () => {
    const c2: SuggestContext = { ...ctx, rules: [{ id: 'r', matchText: 'fresh', action: 'categorize', categoryId: 'gone' }] }
    expect(s('Fresh Market', 10, undefined, c2)).toMatchObject({ categoryId: 'groc', known: false })
  })
})
