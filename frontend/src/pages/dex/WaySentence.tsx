import { Fragment } from 'react'
import { Link } from 'react-router'
import { dexHref } from '../../lib/dex'
import { linkItems, type WayText } from '../../lib/evolution'

/** Frase de um jeito de evoluir, com o nome do item levando à ficha dele no jogo <game>. */
export function WaySentence({ way, game }: { way: WayText; game?: string }) {
  return linkItems(way).map((part, i) =>
    typeof part === 'string' ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <Link key={i} to={dexHref(`/pokedex/item/${part.id}`, game)} className="touch-hit font-semibold text-accent underline underline-offset-2 pointer-coarse:inline-block pointer-coarse:py-1.5">
        {part.name}
      </Link>
    ),
  )
}
