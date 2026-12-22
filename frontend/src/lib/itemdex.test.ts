import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import en from '../locales/en.json'
import ptBR from '../locales/pt-BR.json'
import { filterItems, groupPlaces, itemCategories, itemHref, machineSlug, type ItemPlace, type ItemSummary } from './itemdex'

const item = (slug: string, over: Partial<ItemSummary> = {}): ItemSummary => ({
  slug,
  name: slug,
  category: 'held',
  status: 'normal',
  located: true,
  sprite: null,
  move: null,
  type: null,
  games: null,
  ...over,
})

describe('endereço da ficha', () => {
  it('leva o jogo e tira o "--held" dos cristais Z', () => {
    expect(itemHref('fire-stone', 'frlg')).toBe('/itemdex/fire-stone?game=frlg')
    expect(itemHref(82, 'swsh')).toBe('/itemdex/82?game=swsh')
    expect(itemHref('normalium-z--held', 'sm')).toBe('/itemdex/normalium-z?game=sm')
    expect(itemHref('potion', 'zz')).toBe('/itemdex/potion')
  })

  it('TM001 e TM01 são o mesmo item', () => {
    expect(['TM001', 'TM01', 'HM03', 'TR12', 'TM100'].map(machineSlug)).toEqual(['tm01', 'tm01', 'hm03', 'tr12', 'tm100'])
  })
})

describe('filtro da lista', () => {
  const list = [
    item('Hyper Potion', { category: 'medicine' }),
    item('Potion', { category: 'medicine' }),
    item('Poké Ball', { category: 'balls' }),
    item('TM35', { category: 'machines', move: 'Flamethrower' }),
    item('Eon Ticket', { category: 'key', status: 'event' }),
  ]
  const names = (f: Partial<Parameters<typeof filterItems>[1]>) => filterItems(list, { text: '', category: '', special: false, ...f }).map((i) => i.name)

  it('acha sem acento, põe antes quem começa com o texto e acha o TM pelo golpe', () => {
    expect(names({ text: 'pot' })).toEqual(['Potion', 'Hyper Potion'])
    expect(names({ text: 'poke ball' })).toEqual(['Poké Ball'])
    expect(names({ text: 'flame' })).toEqual(['TM35'])
  })

  it('os de evento só entram com a caixa ligada', () => {
    expect(names({})).not.toContain('Eon Ticket')
    expect(names({ special: true, category: 'key' })).toEqual(['Eon Ticket'])
  })
})

it('junta os lugares da mesma área e deixa os sem área num grupo só', () => {
  const place = (areaId: string | null, method: string): ItemPlace => ({ method, areaId, area: areaId, place: null, condition: null, cost: null, count: 1, versions: null })
  const groups = groupPlaces([place('a', 'ground'), place('b', 'shop'), place('a', 'hidden'), place(null, 'raid'), place(null, 'pickup')])
  expect(groups.map((g) => [g.title, g.places.map((p) => p.method)])).toEqual([
    ['a', ['ground', 'hidden']],
    ['b', ['shop']],
    [null, ['raid', 'pickup']],
  ])
})

it('todo código dos arquivos de itens tem texto nos dois idiomas', () => {
  const folder = new URL('../../../assets/data/items/', import.meta.url)
  const used = { category: new Set<string>(itemCategories), method: new Set<string>(), condition: new Set<string>() }
  for (const file of readdirSync(folder)) {
    const data = JSON.parse(readFileSync(new URL(file, folder), 'utf-8')) as {
      items: { category: string; locations: { method: string; condition?: string }[] }[]
    }
    for (const i of data.items) {
      used.category.add(i.category)
      for (const l of i.locations) {
        used.method.add(l.method)
        if (l.condition) used.condition.add(l.condition)
      }
    }
  }
  for (const locale of [ptBR, en])
    for (const kind of ['category', 'method', 'condition'] as const)
      for (const code of used[kind]) expect((locale.items[kind] as Record<string, string>)[code], `${kind}.${code}`).toBeTruthy()
})
