import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '../../components/ui'
import { spriteUrl } from '../../lib/api'
import { speciesHref, itemName, titleCase, useApiGet } from '../../lib/dex'
import { TypeBadge } from '../dex/TypeBadge'
import type { BattleInfo, BattleMon, BossPokemon, MoveBattleInfo } from './nuzlocke'
import { ItemLink } from '../items/ItemLink'

/**
 * Tipos e status dos Pokémon e tipo/poder dos golpes dos times dados, no jogo. Uma consulta só por tela (os times da
 * etapa juntos); enquanto carrega, os cartões aparecem sem tipo e sem status.
 */
export function useBattleInfo(game: string, parties: BossPokemon[][]) {
  const mons = [...new Set(parties.flat().map((p) => `${p.species}-${p.form}`))].sort()
  const moves = [...new Set(parties.flat().flatMap((p) => p.moves))].sort()
  const query = mons.length ? `/api/dex/battle-info?game=${encodeURIComponent(game)}&mons=${mons.join(',')}&moves=${moves.join(',')}` : null
  const state = useApiGet<BattleInfo>(query)
  const pokemon = new Map((state.data?.pokemon ?? []).map((m) => [`${m.species}-${m.form}`, m]))
  const moveInfo = new Map((state.data?.moves ?? []).map((m) => [m.identifier, m]))
  return { pokemon, moves: moveInfo }
}

type Info = ReturnType<typeof useBattleInfo>

/** Time de um adversário em cartões (dois por linha no computador). */
export function BattleTeam({ party, names, game, info, compact = false }: { party: BossPokemon[]; names: Map<number, string>; game: string; info: Info; compact?: boolean }) {
  return (
    <div className={`grid gap-2 ${compact ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {party.map((p, i) => (
        <BattleMonCard key={i} p={p} names={names} game={game} mon={info.pokemon.get(`${p.species}-${p.form}`)} moves={info.moves} compact={compact} />
      ))}
    </div>
  )
}

const STAT_KEYS = ['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'speed'] as const
const statColor = (v: number) => (v >= 110 ? 'bg-ok' : v >= 80 ? 'bg-amber-400' : v >= 55 ? 'bg-orange-400' : 'bg-red-400')

/**
 * Cartão de um Pokémon do adversário: tipo em cima, nível e nome grandes, habilidade, sprite, total de status; golpes com
 * tipo e poder; barras de status base. Treinador comum sem golpes conhecidos: só o topo.
 */
function BattleMonCard({ p, names, game, mon, moves, compact }: { p: BossPokemon; names: Map<number, string>; game: string; mon?: BattleMon; moves: Map<string, MoveBattleInfo>; compact: boolean }) {
  const { t } = useTranslation()
  const name = names.get(p.species) ?? `#${p.species}`
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-start gap-2 bg-surface2 px-3 pt-2 pb-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1">{mon?.types.map((type) => <TypeBadge key={type} type={type} small />)}</div>
          <div className="mt-1 flex items-end gap-2">
            <div className="text-center leading-none">
              <div className="text-[10px] font-bold tracking-wide text-muted uppercase">{t('nuzlocke.battle.level')}</div>
              <div className="font-display text-2xl font-extrabold tabular-nums">{p.level}</div>
            </div>
            <div className="min-w-0">
              {p.ability && <div className="truncate text-[11.5px] text-muted">{titleCase(p.ability)}</div>}
              <div className="truncate text-lg leading-tight font-bold">{name}</div>
            </div>
          </div>
          {(p.item || p.teraType) && (
            <div className="mt-1 flex flex-wrap gap-1">
              {p.item && (
                <ItemLink item={p.item} game={game} className="hover:opacity-75">
                  <Badge icon="backpack">{itemName(p.item)}</Badge>
                </ItemLink>
              )}
              {p.teraType && <Badge tone="violet">{`${t('nuzlocke.boss.tera')}: ${titleCase(p.teraType)}`}</Badge>}
            </div>
          )}
        </div>
        <Link to={speciesHref(p.species, game, { formIndex: p.form })} className="flex shrink-0 flex-col items-center">
          <img src={spriteUrl(p.species, { formIndex: p.form })} alt="" className="pixelated h-16 w-16" loading="lazy" />
          {mon && <span className="-mt-1 rounded-full bg-surface px-2 text-[11px] font-bold tabular-nums">{mon.stats.total}</span>}
        </Link>
      </div>
      {(p.moves.length > 0 || (mon && !compact)) && (
        <div className="flex gap-3 px-3 py-2">
          {p.moves.length > 0 && (
            <ul className="grid min-w-0 flex-1 grid-cols-2 content-start gap-x-2 gap-y-1.5">
              {p.moves.map((id) => {
                const m = moves.get(id)
                return (
                  <li key={id} className="min-w-0">
                    <div className="flex items-baseline gap-1 text-[12.5px] font-semibold">
                      <span className="truncate">{m?.name ?? titleCase(id)}</span>
                      {m?.power != null && <span className="text-[11px] text-muted tabular-nums">{m.power}</span>}
                    </div>
                    {m && <TypeBadge type={m.type} small />}
                  </li>
                )
              })}
            </ul>
          )}
          {mon && !compact && (
            <dl className="grid w-28 shrink-0 grid-cols-[auto_1fr] items-center gap-x-1.5 gap-y-0.5 text-[10.5px]">
              {STAT_KEYS.map((k) => (
                <div key={k} className="contents">
                  <dt className="text-right font-semibold text-muted">{t(`nuzlocke.battle.stats.${k}`)}</dt>
                  <dd className="flex items-center gap-1">
                    <span className="w-6 text-right tabular-nums">{mon.stats[k]}</span>
                    <span className="h-1.5 flex-1 rounded-full bg-surface2">
                      <span className={`block h-1.5 rounded-full ${statColor(mon.stats[k])}`} style={{ width: `${Math.min(100, (mon.stats[k] / 160) * 100)}%` }} />
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  )
}
