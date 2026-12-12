import { useEffect } from 'react'
import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { Icon } from '~/components/Icon'
import { renderMarkdown } from '~/components/Markdown'
import { Card, Disclaimer, btn } from '~/components/ui'
import { useHousehold } from '~/lib/household'
import { fitsHer } from '~/lib/kids'
import { findLesson, lessonPlace, readingMinutes } from '~/lib/lessons'
import { markLessonRead } from '~/lib/lessons-read'

export const Route = createFileRoute('/_app/learn/$slug')({
  loader: ({ params }) => {
    const found = findLesson(params.slug)
    if (!found) throw notFound()
    return found
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.lesson.title ?? 'Learn'} · Monelle` }] }),
  component: LessonPage,
  notFoundComponent: () => (
    <Card>
      <p className="text-soft">That lesson wasn’t found.</p>
      <Link to="/learn" className={btn('ghost', 'sm', 'mt-3')}>
        All lessons
      </Link>
    </Card>
  ),
})

function LessonPage() {
  const found = Route.useLoaderData()
  const { lesson } = found
  const household = useHousehold()
  // The next lesson is one that fits her (children, widowed).
  const { group, next } = (household.data && lessonPlace(lesson.slug, fitsHer(household.data))) || found
  useEffect(() => markLessonRead(lesson.slug), [lesson.slug])
  return (
    <article className="max-w-[68ch]">
      <div className="pr-[76px] md:pr-0">
        <Link to="/learn" aria-label="All lessons" className="grid size-11 place-items-center rounded-full bg-card text-ink shadow-card">
          <Icon name="back" size={20} strokeWidth={2} />
        </Link>
      </div>
      <p className="mt-5 text-sm text-soft">
        {group} · {readingMinutes(lesson.article)} min read
      </p>
      <h1 className="mt-1 mb-5 text-[30px] leading-tight">{lesson.title}</h1>
      <div className="text-[17px] leading-[1.65] [&_li]:mt-1.5 [&_p+p]:mt-4 [&_p+ul]:mt-3 [&_ul+p]:mt-4">{renderMarkdown(lesson.article)}</div>
      {next && (
        <Link to="/learn/$slug" params={{ slug: next.slug }} className="mt-8 block rounded-[26px] bg-peach px-5 py-4 text-ink no-underline">
          <span className="block text-[13px] font-bold tracking-[0.03em] text-amber uppercase">Next</span>
          <span className="soft mt-1 block text-[20px] leading-snug">{next.title}</span>
        </Link>
      )}
      <Disclaimer />
    </article>
  )
}
