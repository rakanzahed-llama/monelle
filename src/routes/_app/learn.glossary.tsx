import { useState } from 'react'
import { Icon } from '~/components/Icon'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Card, Disclaimer, inputCls } from '~/components/ui'
import { GLOSSARY, searchGlossary, type GlossaryTerm } from '~/lib/glossary'
import { findLesson } from '~/lib/lessons'

export const Route = createFileRoute('/_app/learn/glossary')({
  head: () => ({ meta: [{ title: 'Money words, explained · Monelle' }] }),
  component: Glossary,
})

function Term({ g }: { g: GlossaryTerm }) {
  const lesson = g.lesson ? findLesson(g.lesson)?.lesson : null
  return (
    <div id={g.id} className="scroll-mt-[calc(var(--top-band,0px)+196px)] border-t border-line py-4 first:border-t-0" data-testid="glossary-term">
      <dt className="text-[17px] font-semibold">
        {g.term}
        {g.aka?.length ? <span className="ml-2 text-sm font-normal text-soft">also {g.aka.slice(0, 3).join(', ')}</span> : null}
      </dt>
      <dd className="m-0 mt-1">
        <p>{g.meaning}</p>
        {g.example && (
          <p className="mt-2 rounded-[12px] bg-bg px-3 py-2 text-[15px]">
            <span className="font-semibold">For example: </span>
            {g.example}
          </p>
        )}
        {g.inMona && (
          <p className="mt-2 text-sm text-soft">
            <span className="font-semibold text-sage">In Monelle: </span>
            {g.inMona}
          </p>
        )}
        {lesson && (
          <Link to="/learn/$slug" params={{ slug: lesson.slug }} className="mt-1.5 inline-block text-sm font-semibold text-sage">
            Read more: {lesson.title} →
          </Link>
        )}
      </dd>
    </div>
  )
}

function Glossary() {
  const [q, setQ] = useState('')
  const results = searchGlossary(q)
  const letters = [...new Set(GLOSSARY.map((g) => g.term[0]!.toUpperCase()))]
  const byLetter = letters.map((l) => [l, GLOSSARY.filter((g) => g.term[0]!.toUpperCase() === l)] as const)

  return (
    <article className="max-w-[72ch]">
      {/* Back, search and the letters stay in reach however far down she reads. */}
      <div data-testid="glossary-header" className="sticky top-[var(--top-band,0px)] z-10 -mx-1 -mt-3 border-b border-line bg-bg px-1 pt-2 pb-1">
        <div className="flex items-center gap-3 pr-[76px] md:pr-0">
          <Link to="/learn" aria-label="All lessons" className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
            <Icon name="back" size={20} strokeWidth={2} />
          </Link>
          <h1 className="text-[27px]">Money words, explained</h1>
        </div>
        <label htmlFor="glossary-search" className="sr-only">
          Search money words
        </label>
        <input id="glossary-search" type="search" className={`${inputCls} mt-2.5`} placeholder={`Search ${GLOSSARY.length} words, like equity or APR`} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        {!q && (
          <nav aria-label="Jump to letter" className="mt-1 flex overflow-x-auto [scrollbar-width:none]">
            {letters.map((l) => (
              <a key={l} href={`#letter-${l}`} className="inline-flex min-h-11 min-w-10 flex-none items-center justify-center rounded-full text-sm font-semibold text-sage no-underline">
                {l}
              </a>
            ))}
          </nav>
        )}
      </div>

      <p className="mt-4 text-[17px] leading-[1.6]">
        Money talk is full of words that make simple ideas sound complicated. You don’t need to know them all. Look one up when it comes up, in a letter from the bank, a lawyer’s email or a form.
      </p>

      {q ? (
        <Card className="mt-3">
          {results.length ? (
            <dl className="m-0">
              {results.map((g) => (
                <Term key={g.id} g={g} />
              ))}
            </dl>
          ) : (
            <p className="text-soft">No match for “{q}”. Try a shorter word, or ask Monelle what it means.</p>
          )}
        </Card>
      ) : (
        byLetter.map(([letter, terms]) => (
          <section key={letter} id={`letter-${letter}`} className="mt-4 scroll-mt-[calc(var(--top-band,0px)+196px)]" aria-labelledby={`h-${letter}`}>
            <h2 id={`h-${letter}`} className="mb-1 text-sage">
              {letter}
            </h2>
            <Card>
              <dl className="m-0">
                {terms.map((g) => (
                  <Term key={g.id} g={g} />
                ))}
              </dl>
            </Card>
          </section>
        ))
      )}

      <Card className="mt-6">
        <p>
          Still not sure what something means? <Link to="/ask" state={{ ask: 'Can you explain a money word for me in plain language?' }} className="font-semibold text-sage">Ask Monelle</Link>, in your own words.
        </p>
      </Card>
      <Disclaimer />
    </article>
  )
}
