import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { itemHref, useHeldItems } from '../../../lib/itemdex'
import { ItemSprite } from '../../items/ItemSprite'
import { Section } from './parts'

/** Itens que a espécie selvagem segura no jogo, com link para a Itemdex. Sem nenhum, não mostra nada. */
export function HeldItems({ species, formId, game }: { species: number; formId: number | null; game: string }) {
  const { t } = useTranslation()
  const { data } = useHeldItems(species, formId, game)
  if (!data?.length) return null
  return (
    <Section title={t('dex.general.heldItems')}>
      <p className="text-[12.5px] text-muted">{t('items.holdersHelp')}</p>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((i) => (
          <Link key={i.slug} to={itemHref(i.slug, game)} className="flex min-w-0 items-center gap-2 rounded-lg bg-surface2 px-2 py-1.5 text-sm hover:bg-tile">
            <ItemSprite sprite={i.sprite} className="h-9 w-9" />
            <span className="min-w-0 flex-1 truncate font-semibold">{i.name}</span>
            {i.chance != null && <span className="font-mono text-xs text-muted">{i.chance}%</span>}
          </Link>
        ))}
      </div>
    </Section>
  )
}
