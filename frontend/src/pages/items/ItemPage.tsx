import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError, spriteUrl } from '../../lib/api'
import { dexHref, dexLang, speciesHref, titleCase, useDexGame, versionName } from '../../lib/dex'
import { useWays } from '../../lib/evolution'
import { GAME_VERSIONS, gameVersionByKey } from '../../lib/gameVersions'
import { groupPlaces, itemHref, useItemPage, type ItemEvolution, type ItemPlace } from '../../lib/itemdex'
import { Badge, Callout, Icon, selectClass } from '../../components/ui'
import { TypeBadge } from '../dex/TypeBadge'
import { BackLink, EffectText, Fact, Section } from '../dex/tabs/parts'
import { ItemSprite } from './ItemSprite'

/** Ficha de um item no jogo escolhido: para que serve, onde encontrar, quem segura, golpe do TM e evoluções. */
export default function ItemPage() {
  const { t, i18n } = useTranslation()
  const key = useParams().id ?? ''
  const [game, chooseGame] = useDexGame()
  const state = useItemPage(key, game)
  const item = state.data
  // No Arceus, no SV e no Z-A o item cai do Pokémon vencido ou capturado; não há chance de vir segurando.
  const dropped = ['pla', 'sv', 'za'].includes(game)
  const portuguese = dexLang(i18n.language) === 'pt-BR'
  const money = (n: number) => `₽ ${n.toLocaleString(i18n.language)}`

  const back = (
    <BackLink history to="/itemdex">
      {t('items.title')}
    </BackLink>
  )
  if (!key || (state.error instanceof ApiError && state.error.status === 404))
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Callout tone="amber" icon="help">
          {t('items.notFound')}
        </Callout>
      </div>
    )

  const others = item?.games.filter((g) => g !== game) ?? []

  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ItemSprite sprite={item?.sprite ?? null} category={item?.category} className="h-16 w-16 rounded-xl bg-surface2 p-1.5" />
          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-[23px] leading-tight font-bold break-words md:text-[28px]">{item?.name ?? '…'}</h1>
            <div className="flex flex-wrap items-center gap-1.5">
              {item?.category && <Badge>{t(`items.category.${item.category}`)}</Badge>}
              {item && item.status !== 'normal' && <Badge tone="amber">{t(`items.status.${item.status}`)}</Badge>}
            </div>
          </div>
        </div>
        <select aria-label={t('items.game')} className={`${selectClass} sm:max-w-xs`} value={game} onChange={(e) => chooseGame(e.target.value)}>
          {GAME_VERSIONS.map((g) => (
            <option key={g.key} value={g.key}>
              {item && !item.games.includes(g.key) ? t('items.gameWithout', { game: g.name }) : g.name}
            </option>
          ))}
        </select>
      </div>

      {state.error && (
        <Callout tone="red" icon="error">
          {t('items.error')}
        </Callout>
      )}
      {state.loading && <p className="text-sm text-muted">{t('common.loading')}</p>}
      {item && !item.inGame && (
        <Callout tone="amber" icon="info">
          {t('items.notInGame', { game: gameVersionByKey(game).name })}
        </Callout>
      )}
      {item && item.inGame && item.status !== 'normal' && (
        <Callout tone="amber" icon="event">
          {t(`items.statusHelp.${item.status}`)}
        </Callout>
      )}

      {item && (
        <>
          {(item.flavor || item.effect) && (
            <Section title={t('items.use')}>
              {item.flavor && (
                <div className="space-y-1">
                  <p className="text-sm">{item.flavor.text}</p>
                  {!item.flavor.exact && <p className="text-[12px] text-muted">{t('items.flavorFrom', { game: titleCase(item.flavor.versionGroup) })}</p>}
                </div>
              )}
              {item.effect && (
                <details className="text-sm" open={!item.flavor}>
                  <summary className="cursor-pointer font-semibold text-accent">{t('items.details')}</summary>
                  <div className="mt-1.5">
                    <EffectText text={item.effect} notice={null} />
                  </div>
                </details>
              )}
              {portuguese && <p className="text-[12px] text-muted">{t('items.inEnglish')}</p>}
            </Section>
          )}

          {(item.price || item.referencePrice || item.flingPower) && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {item.price && <Fact label={t('items.price')}>{money(item.price)}</Fact>}
              {item.referencePrice && <Fact label={t('items.referencePrice')}>{money(item.referencePrice)}</Fact>}
              {item.flingPower && <Fact label={t('items.fling')}>{item.flingPower}</Fact>}
            </div>
          )}

          {item.machine && (
            <Section title={t('items.teaches')}>
              <Link
                to={dexHref(`/pokedex/golpe/${item.machine.moveId}`, game)}
                className="flex flex-wrap items-center gap-2 rounded-lg bg-surface2 px-3 py-2 text-sm hover:bg-tile"
              >
                <span className="font-semibold">{item.machine.move}</span>
                <TypeBadge type={item.machine.type} small />
                <span className="text-muted">
                  {item.machine.class ? t(`dex.class.${item.machine.class}`, { defaultValue: item.machine.class }) : '—'} · {item.machine.power ?? '—'} /{' '}
                  {item.machine.accuracy != null ? `${item.machine.accuracy}%` : '—'} · {item.machine.pp ?? '—'} PP
                </span>
              </Link>
            </Section>
          )}

          {item.evolutions.length > 0 && (
            <Section title={t('items.evolves')}>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {item.evolutions.map((e) => (
                  <EvolutionRow key={`${e.fromId}-${e.fromFormId}-${e.toId}-${e.toFormId}`} evolution={e} game={game} />
                ))}
              </div>
            </Section>
          )}

          {item.inGame && (
            <Section title={t('items.where')}>
              {item.locations.length === 0 && (
                <p className="text-sm text-muted">{t(item.status === 'normal' ? (item.holders.length > 0 ? 'items.onlyHeld' : 'items.noPlace') : 'items.noPlaceSpecial')}</p>
              )}
              {item.locations.length > 0 && (
                <ul className="flex flex-col divide-y divide-line">
                  {groupPlaces(item.locations).map((g) => (
                    <li key={g.places[0].areaId ?? 'outros'} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
                      <span className="text-sm font-semibold sm:w-56 sm:shrink-0">{g.title ?? t('items.otherWays')}</span>
                      <ul className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                        {g.places.map((p, i) => (
                          <PlaceRow key={i} place={p} />
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              {item.locations.length > 0 && !item.verified && <p className="text-[12px] text-muted">{t('items.unverified')}</p>}
            </Section>
          )}

          {item.holders.length > 0 && (
            <Section title={t(dropped ? 'items.droppers' : 'items.holders')}>
              <p className="text-[12.5px] text-muted">{t(dropped ? 'items.droppersHelp' : 'items.holdersHelp')}</p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {item.holders.map((h) => (
                  <Link
                    key={`${h.speciesId}-${h.formId}-${h.chance}`}
                    to={speciesHref(h.speciesId, game, { formId: h.formId })}
                    className="flex min-w-0 items-center gap-2 rounded-lg bg-surface2 px-2 py-1.5 text-sm hover:bg-tile"
                  >
                    <img src={spriteUrl(h.speciesId, { form: h.formId })} alt="" loading="lazy" className="h-10 w-10 shrink-0 [image-rendering:pixelated]" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{h.name}</span>
                    {h.chance != null && <span className="font-mono text-xs text-muted">{h.chance}%</span>}
                  </Link>
                ))}
              </div>
            </Section>
          )}

          {others.length > 0 && (
            <Section title={t('items.otherGames')}>
              <div className="flex flex-wrap gap-1.5">
                {others.map((g) => (
                  <Link
                    key={g}
                    to={itemHref(item.slug, g)}
                    replace
                    className="rounded-full border border-line px-3 py-1 text-[13px] font-semibold text-muted hover:text-ink"
                  >
                    {gameVersionByKey(g).name}
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  )
}

/** Um lugar: como se pega ali, o ponto, quantos há, o custo, a condição e as versões. */
function PlaceRow({ place: p }: { place: ItemPlace }) {
  const { t, i18n } = useTranslation()
  const cost = p.cost?.toLocaleString(i18n.language)
  const unit = ['coins', 'bp', 'points', 'ash', 'watts', 'berry_powder'].includes(p.method) ? p.method : 'money'
  return (
    <li className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span>
        {t(`items.method.${p.method}`)}
        {p.place && <span className="text-muted"> · {p.place}</span>}
        {p.count > 1 && <span className="text-muted"> · {p.count}×</span>}
        {cost && <span className="text-muted"> · {t(`items.cost.${unit}`, { cost })}</span>}
      </span>
      {p.condition && <Badge>{t(`items.condition.${p.condition}`)}</Badge>}
      {p.versions?.map((v) => (
        <Badge key={v} tone="sky">
          {versionName(v)}
        </Badge>
      ))}
    </li>
  )
}

function EvolutionRow({ evolution: e, game }: { evolution: ItemEvolution; game: string }) {
  const { text } = useWays()(e.ways)
  const mon = (id: number, form: number | null, name: string) => (
    <Link to={speciesHref(id, game, { formId: form })} className="flex min-w-0 items-center gap-1 font-semibold hover:text-accent">
      <img src={spriteUrl(id, { form })} alt="" loading="lazy" className="h-10 w-10 shrink-0 [image-rendering:pixelated]" />
      <span className="truncate">{name}</span>
    </Link>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 rounded-lg bg-surface2 px-2 py-1.5 text-sm">
      {mon(e.fromId, e.fromFormId, e.fromName)}
      <Icon name="arrow_forward" className="text-[18px] text-muted" />
      {mon(e.toId, e.toFormId, e.toName)}
      <span className="ml-auto text-xs text-muted">{text}</span>
    </div>
  )
}
