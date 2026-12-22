// Itemdex (D46): tipos espelho de GET /api/dex/itemdex (TradeRock.Core/Items/ItemModels.cs) e funções puras.

import type { EvolutionWay } from './evolution'
import { isDexGame, useApiGet } from './dex'

export type ItemStatus = 'normal' | 'event' | 'unreleased'

export interface ItemSummary {
  /** Identificador do PokeAPI (`fire-stone`); os TMs são `tm01`. */
  slug: string
  name: string
  category: ItemCategory
  status: ItemStatus
  /** Sabemos ao menos um lugar, ou um selvagem que segura. */
  located: boolean
  sprite: string | null
  /** Golpe do TM no jogo e o tipo dele. */
  move: string | null
  type: string | null
  /** Só na lista de todos os jogos. */
  games: string[] | null
}

export interface ItemPlace {
  method: string
  areaId: string | null
  area: string | null
  place: string | null
  condition: string | null
  cost: number | null
  count: number
  versions: string[] | null
}

export interface ItemHolder {
  speciesId: number
  formId: number | null
  name: string
  chance: number | null
}

export interface ItemEvolution {
  fromId: number
  fromFormId: number | null
  fromName: string
  toId: number
  toFormId: number | null
  toName: string
  /** Os jeitos que pedem o item, como na ficha da Pokédex. */
  ways: EvolutionWay[]
}

export interface ItemPageData {
  slug: string
  itemId: number | null
  name: string
  category: ItemCategory | null
  status: ItemStatus
  inGame: boolean
  verified: boolean
  sprite: string | null
  flavor: { text: string; versionGroup: string; exact: boolean } | null
  effect: string | null
  price: number | null
  referencePrice: number | null
  flingPower: number | null
  machine: { moveId: number; move: string; type: string; class: string | null; power: number | null; accuracy: number | null; pp: number | null } | null
  locations: ItemPlace[]
  holders: ItemHolder[]
  evolutions: ItemEvolution[]
  games: string[]
}

/** Item que os selvagens da espécie seguram (GET /api/dex/species/{id}/held-items). */
export interface HeldItem {
  slug: string
  name: string
  sprite: string | null
  chance: number | null
}

/** Categorias na ordem do filtro, com o ícone de quem não tem sprite. */
export const ITEM_CATEGORIES = {
  balls: 'sports_baseball',
  medicine: 'medication',
  berries: 'nutrition',
  held: 'backpack',
  evolution: 'diamond',
  machines: 'album',
  battle: 'swords',
  mega_stones: 'change_history',
  z_crystals: 'hexagon',
  treasure: 'paid',
  materials: 'category',
  ingredients: 'grocery',
  mail: 'mail',
  exploration: 'explore',
  key: 'key',
  other: 'inventory_2',
} as const
export type ItemCategory = keyof typeof ITEM_CATEGORIES

export const itemCategories = Object.keys(ITEM_CATEGORIES) as ItemCategory[]

/** Endereço da ficha do item no jogo. Aceita o identificador ou o id do PokeAPI; "--held" dos cristais Z sai. */
export function itemHref(item: string | number, game?: string | null): string {
  const key = String(item).replace(/--(held|bag)$/, '')
  return `/itemdex/${encodeURIComponent(key)}${isDexGame(game) ? `?game=${game}` : ''}`
}

/** Identificador do item de um TM, HM ou TR como a tela escreve ("TM001", "TM01" → `tm01`). */
export function machineSlug(machine: string): string {
  const m = /^(TM|HM|TR)0*(\d+)$/i.exec(machine)
  return m ? `${m[1].toLowerCase()}${m[2].padStart(2, '0')}` : machine.toLowerCase()
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase()

export interface ItemFilter {
  text: string
  category: string
  /** Mostra também os de evento e os que nunca saíram. */
  special: boolean
}

/** Filtra a lista: nome do item ou do golpe do TM, categoria e os marcados à parte. Os que começam com o texto vêm antes. */
export function filterItems(items: ItemSummary[], { text, category, special }: ItemFilter): ItemSummary[] {
  const wanted = plain(text)
  const kept = items.filter(
    (i) =>
      (special || i.status === 'normal') &&
      (!category || i.category === category) &&
      (!wanted || plain(i.name).includes(wanted) || (!!i.move && plain(i.move).includes(wanted))),
  )
  if (!wanted) return kept
  const rank = (i: ItemSummary) => (plain(i.name).startsWith(wanted) ? 0 : 1)
  return kept.map((item, at) => ({ item, at })).sort((a, b) => rank(a.item) - rank(b.item) || a.at - b.at).map((x) => x.item)
}

/** Junta os lugares da mesma área (ou do mesmo lugar sem área nossa), na ordem em que vieram. */
export function groupPlaces(places: ItemPlace[]): { title: string | null; places: ItemPlace[] }[] {
  const groups = new Map<string, { title: string | null; places: ItemPlace[] }>()
  for (const p of places) {
    const key = p.areaId ?? ''
    if (!groups.has(key)) groups.set(key, { title: p.area, places: [] })
    groups.get(key)!.places.push(p)
  }
  return [...groups.values()]
}

export const itemSpriteUrl = (sprite: string) => `/api/sprites/items/${sprite}`

export const useItemList = (game: string) => useApiGet<ItemSummary[]>(`/api/dex/itemdex${game ? `?game=${game}` : ''}`)

export const useItemPage = (key: string, game: string) =>
  useApiGet<ItemPageData>(key ? `/api/dex/itemdex/${encodeURIComponent(key)}?game=${game}` : null)

export const useHeldItems = (species: number, formId: number | null, game: string) =>
  useApiGet<HeldItem[]>(`/api/dex/species/${species}/held-items?game=${game}${formId ? `&form=${formId}` : ''}`)
