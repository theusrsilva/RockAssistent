import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import '../i18n'
import en from '../locales/en.json'
import ptBR from '../locales/pt-BR.json'
import { evolutionView, gameNames } from '../pages/dex/evolutionView'
import type { EvolutionStep } from './dex'
import { describeWay, describeWays, linkItems, type EvolutionWay } from './evolution'

const pt = i18n.getFixedT('pt-BR')
const english = i18n.getFixedT('en')
const typeName = (t: string) => pt(`dex.types.${t}`)
const say = (way: EvolutionWay) => describeWay(way, pt, typeName).text

describe('jeitos de evoluir em frase', () => {
  it.each<[EvolutionWay, string]>([
    [{ method: 'level', level: 16 }, 'Suba até o nível 16.'],
    [{ method: 'item', item: 'Leaf Stone' }, 'Use uma Leaf Stone.'],
    [{ method: 'item', item: 'Linking Cord' }, 'Use o item Linking Cord.'],
    [{ method: 'trade' }, 'Troque com alguém.'],
    [{ method: 'trade', heldItem: 'Metal Coat' }, 'Troque com alguém segurando Metal Coat.'],
    [{ method: 'trade', tradeFor: 'Shelmet' }, 'Troque com alguém por um Shelmet.'],
    [{ method: 'level', friendship: 220, time: 'day' }, 'Suba 1 nível com amizade alta, de dia.'],
    [{ method: 'level', place: 'moss_rock', locations: ['Eterna Forest'] }, 'Suba 1 nível perto da Moss Rock (Eterna Forest).'],
    [{ method: 'level', level: 20, gender: 'female' }, 'Suba até o nível 20 (só fêmea).'],
    [{ method: 'level', level: 25, time: 'night', version: 'ultra-moon' }, 'Suba até o nível 25 à noite (só no Ultra Moon).'],
    [{ method: 'level', level: 32, partyType: 'dark' }, 'Suba até o nível 32 com um Pokémon do tipo Sombrio na equipe.'],
    [{ method: 'level', move: 'Ancient Power' }, 'Suba 1 nível sabendo Ancient Power.'],
    [{ method: 'use_move', move: 'Rage Fist', count: 20 }, 'Use Rage Fist 20 vezes e suba 1 nível.'],
    [{ method: 'level', friendship: 160, time: 'night', menu: true }, 'Evolua pelo menu da equipe com amizade alta, à noite.'],
    [{ method: 'use_move', move: 'Rage Fist', count: 20, menu: true }, 'Use Rage Fist 20 vezes e evolua pelo menu da equipe.'],
    [{ method: 'level', beauty: 170, place: 'daisy_oak', locations: ['Pallet Town'] }, 'Suba 1 nível com a Beleza alta, pelas massagens da Daisy Oak (Pallet Town).'],
    [{ method: 'damage_taken', count: 49, place: 'bridge', locations: ['Coulant Waterway, Wild Zone 17'] }, 'Perca pelo menos 49 de HP em batalha sem desmaiar e passe por baixo da ponte (Coulant Waterway, Wild Zone 17).'],
    [{ method: 'level', level: 14, nationalDex: true }, 'Suba até o nível 14 (só com a National Dex).'],
  ])('%j', (way, text) => expect(say(way)).toBe(text))

  it('o número da amizade fica no "i"', () => {
    const { text, info } = describeWay({ method: 'level', friendship: 160 }, pt, typeName)
    expect(text).not.toContain('160')
    expect(info).toContain('160')
    expect(describeWay({ method: 'level', level: 16 }, pt, typeName).info).toBeNull()
  })

  it('junta alternativas com "ou", sem estragar nomes com ponto', () => {
    const ways: EvolutionWay[] = [{ method: 'level', place: 'magnetic_field', locations: ['Mt. Coronet'] }, { method: 'item', item: 'Thunder Stone' }]
    expect(describeWays(ways, pt, typeName).text).toBe('Suba 1 nível no campo magnético (Mt. Coronet), ou use uma Thunder Stone.')
    expect(describeWays(ways, english, (x) => x).text).toBe('Level up in the magnetic field (Mt. Coronet), or use the Thunder Stone.')
  })

  it('separa o nome do item para virar link', () => {
    const stone = { id: 85, name: 'Leaf Stone' }
    const cord = { id: 2160, name: 'Linking Cord' }
    const ways: EvolutionWay[] = [{ method: 'item', item: stone.name, itemId: stone.id }, { method: 'trade', heldItem: cord.name, heldItemId: cord.id }]
    expect(linkItems(describeWays(ways, pt, typeName))).toEqual(['Use uma ', stone, ', ou troque com alguém segurando ', cord, '.'])
    expect(linkItems(describeWay({ method: 'trade' }, pt, typeName))).toEqual(['Troque com alguém.'])
  })

  it('os dois idiomas têm as mesmas chaves', () => {
    const keys = (o: object, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [prefix + k]))
    expect(keys(en.evolution)).toEqual(keys(ptBR.evolution))
  })
})

describe('o que a ficha mostra', () => {
  const step = (over: Partial<EvolutionStep> & { speciesId: number }): EvolutionStep => ({
    name: String(over.speciesId), fromSpeciesId: null, status: 'here', ways: [], reason: null, others: [], ...over,
  })
  const others = [{ games: ['gs', 'c'], ways: [{ method: 'trade' }] }]

  it('esconde o que é de outro jogo, conta e mantém a espécie da ficha', () => {
    const chain = [step({ speciesId: 41 }), step({ speciesId: 42, fromSpeciesId: 41 }), step({ speciesId: 169, fromSpeciesId: 42, status: 'elsewhere', others })]
    const golbat = evolutionView(chain, 42)
    expect(golbat.stages.map((s) => s.map((x) => x.speciesId))).toEqual([[41], [42]])
    expect(golbat.others.map((o) => [o.from.speciesId, o.step.speciesId])).toEqual([[42, 169]])
    expect(evolutionView(chain, 169).stages).toHaveLength(3)
  })

  it('sem o bebê no jogo, a cadeia começa em quem existe', () => {
    const chain = [step({ speciesId: 172, status: 'elsewhere' }), step({ speciesId: 25, fromSpeciesId: 172, others }), step({ speciesId: 26, fromSpeciesId: 25 })]
    const view = evolutionView(chain, 25)
    expect(view.stages.map((s) => s[0].speciesId)).toEqual([25, 26])
    expect(view.others).toHaveLength(1)
  })

  it('duas formas da mesma espécie ficam no mesmo estágio', () => {
    const chain = [step({ speciesId: 744 }), step({ speciesId: 745, fromSpeciesId: 744 }), step({ speciesId: 745, fromSpeciesId: 744, formId: 10126 })]
    expect(evolutionView(chain, 744).stages[1]).toHaveLength(2)
  })

  it('nomes dos jogos', () => expect(gameNames(['gs', 'c'])).toBe('Gold/Silver, Crystal'))
})
