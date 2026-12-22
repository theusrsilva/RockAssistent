import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { itemHref } from '../../lib/itemdex'

/** Link para a ficha do item no jogo (o Voltar de lá traz de volta para cá). */
export function ItemLink({ item, game, className = 'hover:text-accent hover:underline', children }: {
  item: string | number
  game?: string | null
  className?: string
  children: ReactNode
}) {
  return (
    <Link to={itemHref(item, game)} className={className}>
      {children}
    </Link>
  )
}
