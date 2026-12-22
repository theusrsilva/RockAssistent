// Jeitos de evoluir (EvolutionWay do backend, D44) em texto: um tradutor só para a ficha da Pokédex e o Nuzlocke.

import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useTypeName } from '../pages/dex/TypeBadge'
import { versionName } from './dex'

/** Um jeito de evoluir, em partes; o que não vale vem nulo (ou false). Nomes de itens, golpes e lugares em inglês. */
export interface EvolutionWay {
  method: string
  level?: number | null
  item?: string | null
  /** Id da ficha do item (/pokedex/item/:id). */
  itemId?: number | null
  heldItem?: string | null
  heldItemId?: number | null
  time?: string | null
  gender?: string | null
  move?: string | null
  moveType?: string | null
  friendship?: number | null
  affection?: number | null
  beauty?: number | null
  stats?: string | null
  partySpecies?: string | null
  partyType?: string | null
  tradeFor?: string | null
  rain?: boolean
  upsideDown?: boolean
  place?: string | null
  locations?: string[] | null
  count?: number | null
  version?: string | null
  nature?: string | null
  chance?: string | null
  needsBall?: boolean
  nationalDex?: boolean
  /** Arceus e Z-A: evolui pelo menu, sem subir de nível. */
  menu?: boolean
}

export interface WayText {
  /** Frase curta: "Suba 1 nível com amizade alta, de dia." */
  text: string
  /** Números e explicações, para o "i"; nulo quando não há. */
  info: string | null
  /** Itens citados na frase, para virar link. */
  items: { id: number; name: string }[]
}

/** Frase em pedaços: texto e itens (com id), na ordem em que aparecem. */
export function linkItems({ text, items }: Pick<WayText, 'text' | 'items'>): (string | { id: number; name: string })[] {
  let parts: (string | { id: number; name: string })[] = [text]
  for (const item of items)
    parts = parts.flatMap((p) => {
      if (typeof p !== 'string') return [p]
      const at = p.indexOf(item.name)
      return at < 0 ? [p] : [p.slice(0, at), item, p.slice(at + item.name.length)].filter((x) => x !== '')
    })
  return parts
}

/** Um jeito de evoluir em frase, no idioma da tela. */
export function describeWay(way: EvolutionWay, t: TFunction, typeName: (type: string) => string): WayText {
  const base =
    way.method === 'level' ? (way.level ? 'level' : 'levelUp')
    : way.method === 'item' ? (way.item?.endsWith(' Stone') ? 'stone' : 'item')
    : way.method === 'shed' && way.needsBall ? 'shedBall'
    : way.method
  const head = t(`evolution.base.${way.menu ? `${base}Menu` : base}`, { level: way.level, item: way.item, count: way.count ?? 0, move: way.move })

  // `move` já está na frase dos métodos que contam golpes.
  const parts: string[] = []
  const add = (key: string | null | undefined | false, values: Record<string, unknown> = {}) => {
    if (key) parts.push(t(`evolution.with.${key}`, values))
  }
  add(way.friendship != null && 'friendship')
  add(way.affection != null && 'affection', { count: way.affection })
  add(way.beauty != null && 'beauty')
  add(way.tradeFor && 'tradeFor', { name: way.tradeFor })
  add(way.heldItem && 'holding', { item: way.heldItem })
  add(way.method === 'level' && way.move && 'move', { move: way.move })
  add(way.moveType && 'moveType', { type: typeName(way.moveType ?? '') })
  add(way.partySpecies && 'partySpecies', { name: way.partySpecies })
  add(way.partyType && 'partyType', { type: typeName(way.partyType ?? '') })
  add(way.stats)
  add(way.time)
  add(way.rain && 'rain')
  add(way.upsideDown && 'upsideDown')
  add(way.place, { where: (way.locations ?? []).join(', ') })

  const limits: string[] = []
  const limit = (key: string | null | undefined | false, values: Record<string, unknown> = {}) => {
    if (key) limits.push(t(`evolution.with.${key}`, values))
  }
  limit(way.gender)
  limit(way.version && 'version', { version: versionName(way.version ?? '') })
  limit(way.nature && 'nature')
  limit(way.chance)
  limit(way.nationalDex && 'nationalDex')

  const body = [parts.length > 0 ? `${head} ${parts[0]}` : head, ...parts.slice(1)].join(', ')
  const info = [
    way.friendship != null && t('evolution.info.friendship', { count: way.friendship }),
    way.affection != null && t('evolution.info.affection'),
    way.beauty != null && t(`evolution.info.${way.place === 'daisy_oak' ? 'daisyOak' : 'beauty'}`, { count: way.beauty }),
    way.nature && t(`evolution.info.${way.nature}`),
    way.chance && t(`evolution.info.${way.chance}`),
    way.nationalDex && t('evolution.info.nationalDex'),
    (way.method === 'recoil' || way.method === 'spin') && t(`evolution.info.${way.method}`),
  ].filter((x): x is string => typeof x === 'string')
  return {
    text: `${limits.length > 0 ? `${body} (${limits.join('; ')})` : body}.`,
    info: info.length > 0 ? info.join(' ') : null,
    items: [
      { id: way.itemId, name: way.item },
      { id: way.heldItemId, name: way.heldItem },
    ].filter((x): x is { id: number; name: string } => !!x.id && !!x.name),
  }
}

/** Vários jeitos numa frase só: "Use uma Leaf Stone, ou suba 1 nível perto da Moss Rock (Eterna Forest)." */
export function describeWays(ways: EvolutionWay[], t: TFunction, typeName: (type: string) => string): WayText {
  const all = ways.map((w) => describeWay(w, t, typeName))
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
  const info = [...new Set(all.map((w) => w.info).filter((x): x is string => x !== null))]
  return {
    text: all.length > 0 ? `${all.map((w, i) => (i === 0 ? w.text : lower(w.text)).replace(/\.$/, '')).join(`, ${t('evolution.or')} `)}.` : '',
    info: info.length > 0 ? info.join(' ') : null,
    items: all.flatMap((w) => w.items),
  }
}

/** Tradutor pronto para os componentes. */
export function useWays(): (ways: EvolutionWay[]) => WayText {
  const { t } = useTranslation()
  const typeName = useTypeName()
  return (ways) => describeWays(ways, t, typeName)
}
