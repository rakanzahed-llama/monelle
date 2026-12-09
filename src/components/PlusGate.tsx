import { Link } from '@tanstack/react-router'
import { PLUS_FEATURES } from '~/lib/plus'
import { Card, Muted, PlusBadge, Row, btn } from './ui'

/** A calm note about what Plus adds and how to get it, where adding something needs Plus. */
export function PlusNote({ feature }: { feature: string }) {
  return (
    <Card data-testid="plus-note">
      <Row>
        <h2>{feature} is part of Monelle Plus</h2>
        <PlusBadge />
      </Row>
      <Muted className="mt-1.5">Everything you need to get steady and reach your goals is free. Plus adds the extras that cost us to run:</Muted>
      <ul className="mt-2 list-disc pl-5 text-sm">
        {PLUS_FEATURES.map((f) => (
          <li key={f.title} className="mt-1">
            <b className="font-semibold">{f.title}</b>: {f.detail}
            {f.soon ? ' (coming soon)' : ''}
          </li>
        ))}
      </ul>
      <Muted className="mt-3">Many legal aid and support organizations give Monelle Plus codes. If you have one, tap Enter a code below.</Muted>
      <Link to="/profile" hash="plus" className={btn('solid', 'sm', 'mt-3')}>
        Enter a code
      </Link>
    </Card>
  )
}
