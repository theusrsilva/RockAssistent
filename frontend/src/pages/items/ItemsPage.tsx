import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { isDexGame, loadDexGame, saveDexGame, titleCase } from '../../lib/dex'
import { GAME_VERSIONS } from '../../lib/gameVersions'
import { filterItems, itemCategories, itemHref, useItemList } from '../../lib/itemdex'
import { Badge, Button, Callout, Field, PageTitle, inputClass, selectClass } from '../../components/ui'
import { TypeBadge } from '../dex/TypeBadge'
import { ItemSprite } from './ItemSprite'

/** Quantos cartões entram na tela de cada vez (a lista inteira vem numa busca só). */
const pageSize = 60
const canObserve = typeof IntersectionObserver !== 'undefined'

/**
 * Lista da Itemdex: os itens do jogo escolhido (o mesmo da Pokédex) ou de todos, com busca pelo nome do item ou do golpe do
 * TM e filtro de categoria, guardados no endereço. Os de evento e os que nunca saíram ficam de fora até ligar a caixa.
 */
export default function ItemsPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const text = params.get('q') ?? ''
  const category = params.get('categoria') ?? ''
  const special = params.get('especiais') === '1'
  // "?jogo=" vazio = todos os jogos; sem o parâmetro, o último jogo da Pokédex.
  const wanted = params.get('jogo')
  const [saved] = useState(loadDexGame)
  const game = wanted === '' || isDexGame(wanted) ? wanted : saved
  const list = useItemList(game)
  const [shown, setShown] = useState(pageSize)
  const sentinel = useRef<HTMLDivElement>(null)

  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  const chooseGame = (key: string) => {
    if (key) saveDexGame(key)
    setParam('jogo', key)
  }

  const all = list.data
  const items = useMemo(() => filterItems(all ?? [], { text, category, special }), [all, text, category, special])
  const categories = useMemo(() => itemCategories.filter((c) => all?.some((i) => i.category === c)), [all])
  const specials = useMemo(() => (all ?? []).filter((i) => i.status !== 'normal').length, [all])
  useEffect(() => setShown(pageSize), [text, category, special, game])

  // Mostra a próxima leva quando o fim da lista chega perto da tela.
  const more = items.length > shown
  useEffect(() => {
    const node = sentinel.current
    if (!more || !node || !canObserve) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setShown((n) => n + pageSize), {
      rootMargin: '600px',
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [more, shown])

  return (
    <div className="flex flex-col gap-5">
      <div>
        <PageTitle>{t('items.title')}</PageTitle>
        <p className="mt-1 text-sm text-muted">{t('items.sub')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('items.search')}>
          <input
            className={inputClass}
            type="search"
            value={text}
            placeholder={t('items.searchPlaceholder')}
            onChange={(e) => setParam('q', e.target.value || null)}
          />
        </Field>
        <Field label={t('items.game')}>
          <select className={selectClass} value={game} onChange={(e) => chooseGame(e.target.value)}>
            <option value="">{t('dex.allGames')}</option>
            {GAME_VERSIONS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('items.categoryLabel')}>
          <select className={selectClass} value={category} onChange={(e) => setParam('categoria', e.target.value || null)}>
            <option value="">{t('items.allCategories')}</option>
            {/* A categoria escolhida continua na lista mesmo que o jogo novo não tenha nenhum item dela. */}
            {itemCategories.filter((c) => categories.includes(c) || c === category).map((c) => (
              <option key={c} value={c}>
                {t(`items.category.${c}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {specials > 0 && (
        <label className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-full border border-line bg-surface px-3 py-1 text-[13px] select-none">
          <input type="checkbox" className="accent-accent" checked={special} onChange={(e) => setParam('especiais', e.target.checked ? '1' : null)} />
          {t('items.special', { count: specials })}
        </label>
      )}

      {list.error && (
        <Callout tone="red" icon="error">
          {t('items.error')}
        </Callout>
      )}
      {list.loading && <p className="text-sm text-muted">{t('common.loading')}</p>}
      {all && (
        <p className="text-sm text-muted" aria-live="polite">
          {items.length === 0 ? t('items.empty') : t('items.count', { count: items.length })}
        </p>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, shown).map((i) => (
            <Link
              key={i.slug}
              // Sem jogo na lista, a ficha abre no jogo mais novo que tem o item.
              to={itemHref(i.slug, game || i.games?.at(-1))}
              className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 hover:bg-surface2"
            >
              <ItemSprite sprite={i.sprite} category={i.category} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{i.move ? `${i.name} ${i.move}` : i.name || titleCase(i.slug)}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {t(`items.category.${i.category}`)}
                  {i.type && <TypeBadge type={i.type} small />}
                  {i.games && <span>· {t('items.inGames', { count: i.games.length })}</span>}
                  {i.status !== 'normal' && <Badge tone="amber">{t(`items.status.${i.status}`)}</Badge>}
                  {i.status === 'normal' && !i.located && <span>· {t('items.noPlaceShort')}</span>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
      {more && (
        <div ref={sentinel} className="flex min-h-10 justify-center">
          {!canObserve && (
            <Button variant="secondary" onClick={() => setShown((n) => n + pageSize)}>
              {t('dex.loadMore')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
