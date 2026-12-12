import { Link, createFileRoute } from '@tanstack/react-router'
import { PageLoading } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Head, Stack } from '~/components/ui'
import { GLOSSARY } from '~/lib/glossary'
import { lessonGroupsFor, readingMinutes } from '~/lib/lessons'
import { useHousehold } from '~/lib/household'
import { fitsHer } from '~/lib/kids'
import { useLessonsRead } from '~/lib/lessons-read'

export const Route = createFileRoute('/_app/learn/')({
  head: () => ({ meta: [{ title: 'Learn · Monelle' }] }),
  component: Learn,
})

const rowCls = 'flex min-h-11 items-center gap-3 py-3 text-ink no-underline'

function Learn() {
  const read = useLessonsRead()
  const household = useHousehold()
  // Wait for her data, so a lesson that doesn't fit never flashes up. If it can't load, show every lesson.
  const groups = lessonGroupsFor(household.data ? fitsHer(household.data) : { kids: true, support: true, widowed: false, partner: true })
  const ALL_LESSONS = groups.flatMap((g) => g.lessons)
  const done = ALL_LESSONS.filter((l) => read.includes(l.slug)).length
  const next = ALL_LESSONS.find((l) => !read.includes(l.slug))
  if (household.isPending) return <PageLoading />
  return (
    <>
      <Head title="Learn" sub="Plain lessons, a few minutes each" back={{ to: '/more' }} />
      <Stack>
        {next && (
          <Link to="/learn/$slug" params={{ slug: next.slug }} className="block rounded-[26px] bg-peach px-5 py-[18px] text-ink no-underline">
            <span className="inline-block rounded-full bg-card px-2.5 py-1 text-[12px] font-bold tracking-[0.03em] uppercase">{done ? 'Up next' : 'Start here'}</span>
            <span className="soft mt-2.5 block text-[22px] leading-snug">{next.title}</span>
            <span className="mt-1 block text-sm text-[light-dark(#5a3a26,var(--soft))]">{readingMinutes(next.article)} min read</span>
          </Link>
        )}
        <p className="px-1 text-[15px] text-soft">
          {done === 0 ? `${ALL_LESSONS.length} short lessons. General information, not legal or financial advice.` : done === ALL_LESSONS.length ? `All ${done} read. You did that.` : `${done} of ${ALL_LESSONS.length} read. Keep going.`}
        </p>
        <div className="rounded-[26px] bg-card px-5 py-1 shadow-card">
          <Link to="/learn/glossary" className={rowCls}>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Words explained</span>
              <span className="block text-sm text-soft">{GLOSSARY.length} money words you might hear, in plain English</span>
            </span>
            <span className="text-soft">
              <Icon name="chevron" size={16} strokeWidth={2} />
            </span>
          </Link>
        </div>
        {groups.map((g) => (
          <section key={g.group} aria-label={g.group}>
            <h2 className="mb-2 px-1 text-[13px] font-bold tracking-[0.03em] text-soft uppercase [font-family:inherit]">{g.group}</h2>
            <ul className="m-0 list-none rounded-[26px] bg-card px-5 py-1 shadow-card [&>li+li]:border-t [&>li+li]:border-line">
              {g.lessons.map((l) => {
                const isRead = read.includes(l.slug)
                return (
                  <li key={l.slug}>
                    <Link to="/learn/$slug" params={{ slug: l.slug }} className={rowCls}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base">{l.title}</span>
                        <span className="block text-sm text-soft">{isRead ? 'Read' : `${readingMinutes(l.article)} min`}</span>
                      </span>
                      {isRead ? (
                        <span className="grid size-[26px] flex-none place-items-center rounded-full bg-sage text-on-sage" aria-label="Read">
                          <Icon name="check" size={14} strokeWidth={2.5} />
                        </span>
                      ) : (
                        <span className="text-soft">
                          <Icon name="chevron" size={16} strokeWidth={2} />
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <p className="text-center text-[13px] text-soft">General information, not financial or legal advice.</p>
      </Stack>
    </>
  )
}
