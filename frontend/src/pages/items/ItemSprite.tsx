import { Icon } from '../../components/ui'
import { ITEM_CATEGORIES, itemSpriteUrl, type ItemCategory } from '../../lib/itemdex'

/** Sprite do item; sem sprite embutido, o ícone da categoria. */
export function ItemSprite({ sprite, category, className = 'h-12 w-12' }: { sprite: string | null; category?: ItemCategory | null; className?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center ${className}`}>
      {sprite ? (
        <img src={itemSpriteUrl(sprite)} alt="" loading="lazy" className="h-full w-full object-contain [image-rendering:pixelated]" />
      ) : (
        <Icon name={ITEM_CATEGORIES[category ?? 'other']} className="text-[28px] text-muted" />
      )}
    </span>
  )
}
