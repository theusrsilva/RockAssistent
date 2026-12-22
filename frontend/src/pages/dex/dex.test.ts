import { describe, expect, it } from 'vitest'
import {
  dexHref,
  speciesHref,
  formatMultiplier,
  genderRatio,
  groupLearners,
  multiplierClass,
  sortMoves,
  versionName,
  type LearnedMove,
} from '../../lib/dex'

describe('multiplicador de dano', () => {
  it('escolhe a cor pelo multiplicador', () => {
    expect(multiplierClass(4)).toContain('bg-bad-soft')
    expect(multiplierClass(2)).toContain('bg-bad-soft')
    expect(multiplierClass(0.5)).toContain('bg-ok-soft')
    expect(multiplierClass(0.25)).toContain('bg-ok-soft')
    expect(multiplierClass(0)).toContain('bg-tile')
    expect(multiplierClass(1)).not.toMatch(/bad|ok-soft|tile/)
  })

  it('mostra frações', () => {
    expect(formatMultiplier(4)).toBe('×4')
    expect(formatMultiplier(0.5)).toBe('×½')
    expect(formatMultiplier(0.25)).toBe('×¼')
    expect(formatMultiplier(0)).toBe('×0')
    expect(formatMultiplier(1)).toBe('×1')
  })
})

const move = (over: Partial<LearnedMove>): LearnedMove => ({
  id: 1,
  identifier: 'tackle',
  name: 'Tackle',
  type: 'normal',
  class: 'physical',
  power: 40,
  accuracy: 100,
  pp: 35,
  level: null,
  machineNumber: null,
  machine: null,
  ...over,
})

describe('ordenação de golpes', () => {
  const moves = [
    move({ id: 1, name: 'Lick', level: 1, power: 30 }),
    move({ id: 2, name: 'Hypnosis', level: 1, power: null, class: 'status' }),
    move({ id: 3, name: 'Shadow Ball', level: 33, power: 80 }),
    move({ id: 4, name: 'Curse', level: 13, power: null }),
  ]

  it('por nível, com empate pelo nome', () => {
    expect(sortMoves(moves, 'level', 'asc').map((m) => m.name)).toEqual(['Hypnosis', 'Lick', 'Curse', 'Shadow Ball'])
  })

  it('por força, sem força vai para o fim nos dois sentidos', () => {
    expect(sortMoves(moves, 'power', 'desc').map((m) => m.name)).toEqual(['Shadow Ball', 'Lick', 'Curse', 'Hypnosis'])
    expect(sortMoves(moves, 'power', 'asc').map((m) => m.name)).toEqual(['Lick', 'Shadow Ball', 'Curse', 'Hypnosis'])
  })

  it('por TM usa o número da máquina', () => {
    const tms = [move({ name: 'B', machineNumber: 30 }), move({ name: 'A', machineNumber: 6 })]
    expect(sortMoves(tms, 'machine', 'asc').map((m) => m.name)).toEqual(['A', 'B'])
  })

  it('não muda a lista original', () => {
    const copy = [...moves]
    sortMoves(moves, 'name', 'desc')
    expect(moves).toEqual(copy)
  })
})

describe('gênero', () => {
  it('converte a taxa do PokeAPI (oitavos de fêmea)', () => {
    expect(genderRatio(-1)).toBeNull()
    expect(genderRatio(4)).toEqual({ female: 50, male: 50 })
    expect(genderRatio(1)).toEqual({ female: 12.5, male: 87.5 })
    expect(genderRatio(8)).toEqual({ female: 100, male: 0 })
  })
})

describe('nome da versão', () => {
  it('usa o nome do jogo', () => {
    expect(versionName('leafgreen')).toBe('LeafGreen')
    expect(versionName('scarlet')).toBe('Scarlet')
    expect(versionName('legends-za')).toBe('Legends: Z-A')
    expect(versionName('colosseum')).toBe('Colosseum')
  })
})

describe('quem aprende o golpe', () => {
  it('agrupa por jeito de aprender, na ordem fixa, e junta os raros em "outros"', () => {
    const l = (speciesId: number, method: string, level: number | null = null) => ({ speciesId, name: `#${speciesId}`, method, level })
    const groups = groupLearners([l(1, 'machine'), l(2, 'level-up', 5), l(3, 'light-ball-egg'), l(4, 'egg'), l(5, 'level-up', 1)])
    expect(groups.map((g) => g.method)).toEqual(['level-up', 'machine', 'egg', 'other'])
    expect(groups[0].learners.map((x) => x.speciesId)).toEqual([2, 5])
    expect(groups[3].learners[0].method).toBe('light-ball-egg')
  })
})

describe('link da Pokédex no jogo do guia', () => {
  it('acrescenta ?game= nas fichas e nos golpes', () => {
    expect(dexHref('/pokedex/25', 'frlg')).toBe('/pokedex/25?game=frlg')
    expect(dexHref('/pokedex/golpe/33', 'sv')).toBe('/pokedex/golpe/33?game=sv')
  })
  it('mantém a consulta e a âncora', () => {
    expect(dexHref('/pokedex/25?aba=moves#x', 'frlg')).toBe('/pokedex/25?aba=moves&game=frlg#x')
  })
  it('não troca um ?game= já escrito', () => {
    expect(dexHref('/pokedex/25?game=sv', 'frlg')).toBe('/pokedex/25?game=sv')
  })
  it('ignora jogo desconhecido, sem jogo e outros endereços', () => {
    expect(dexHref('/pokedex/25', 'nada')).toBe('/pokedex/25')
    expect(dexHref('/pokedex/25', undefined)).toBe('/pokedex/25')
    expect(dexHref('/pokedex', 'frlg')).toBe('/pokedex')
    expect(dexHref('/guias/games/frlg', 'frlg')).toBe('/guias/games/frlg')
  })
})

describe('link da espécie no jogo e na forma', () => {
  it('leva o jogo e a forma pelo id ou pela posição', () => {
    expect(speciesHref(88, 'usum')).toBe('/pokedex/88?game=usum')
    expect(speciesHref(88, 'usum', { formId: 10112 })).toBe('/pokedex/88?forma=10112&game=usum')
    expect(speciesHref(88, 'usum', { formIndex: 1 })).toBe('/pokedex/88?formaN=1&game=usum')
  })
  it('o id vence a posição; a forma padrão não entra', () => {
    expect(speciesHref(88, 'usum', { formId: 10112, formIndex: 1 })).toBe('/pokedex/88?forma=10112&game=usum')
    expect(speciesHref(88, 'usum', { formId: null, formIndex: 0 })).toBe('/pokedex/88?game=usum')
    expect(speciesHref(88, 'gen4', { formIndex: 1 })).toBe('/pokedex/88?formaN=1')
  })
})
