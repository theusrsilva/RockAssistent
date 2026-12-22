import { describe, expect, it } from 'vitest'
import { activeRules, areaUsed, bossTeam, chosenVariant, defaultMoves, evolveOptions, formatRule, formatRules, onlyLevel, overCap, runStats, sortAreas, type BossBattle, type MonInfo, type NuzlockeRules, type RunView } from './nuzlocke'
import type { EvolutionWay } from '../../lib/evolution'

const mon = (over: Partial<MonInfo>): MonInfo => ({
  id: over.id ?? 'm',
  areaId: 'route-1',
  species: 16,
  form: 0,
  nickname: 'Pidge',
  level: 10,
  status: 'party',
  deathCause: null,
  caughtAt: '2026-11-06T18:00:00Z',
  diedAt: null,
  moves: [],
  shiny: false,
  ...over,
})

const rules: NuzlockeRules = {
  firstEncounterOnly: true,
  nicknameRequired: true,
  faintIsDeath: true,
  speciesClause: false,
  shinyClause: false,
  dupesClause: false,
  levelCapRequired: false,
  custom: null,
}

const view = (over: Partial<RunView>): RunView => ({
  run: { id: 'r', name: 'Kanto', gameKey: 'frlg', version: 'firered', starter: null, rules, status: 'active', startedAt: '', endedAt: null, currentAreaId: 'route-1' },
  currentArea: null,
  nextBoss: null,
  levelCap: null,
  areaEncounters: [],
  areaTrainers: [],
  trainersAvailable: true,
  steps: [],
  currentStep: null,
  stepBoss: null,
  optionalBosses: [],
  party: [],
  box: [],
  graveyard: [],
  overCap: [],
  lost: [],
  defeatedBosses: [],
  visitedAreas: [],
  ...over,
})

/** t falso: devolve a chave e os valores, para conferir o que foi pedido. */
const t = ((key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key)) as never

const route1 = { id: 'route-1', kind: 'route' }
const route2 = { id: 'route-2', kind: 'route' }

describe('overCap', () => {
  it('lista quem passou do cap', () => {
    const party = [mon({ id: 'a', level: 14 }), mon({ id: 'b', level: 15 }), mon({ id: 'c', level: 16 })]
    expect(overCap(party, 15).map((m) => m.id)).toEqual(['c'])
  })
  it('sem cap ninguém passa', () => {
    expect(overCap([mon({ level: 100 })], null)).toEqual([])
    expect(overCap([mon({ level: 100 })], 0)).toEqual([])
  })
})

describe('regras', () => {
  it('lista as regras ligadas na ordem fixa', () => {
    expect(activeRules({ ...rules, dupesClause: true })).toEqual(['firstEncounterOnly', 'nicknameRequired', 'faintIsDeath', 'dupesClause'])
  })
  it('formata cada regra pela chave de tradução', () => {
    expect(formatRule(t, 'shinyClause')).toBe('nuzlocke.rules.shinyClause.name')
  })
  it('junta as regras e o texto livre', () => {
    expect(formatRules(t, { ...rules, faintIsDeath: false, nicknameRequired: false, custom: '  Sem itens  ' })).toEqual([
      'nuzlocke.rules.firstEncounterOnly.name',
      'Sem itens',
    ])
  })
  it('sem nenhuma regra', () => {
    const none = { ...rules, firstEncounterOnly: false, nicknameRequired: false, faintIsDeath: false }
    expect(formatRules(t, none)).toEqual(['nuzlocke.rules.none'])
  })
})

describe('áreas', () => {
  it('área usada ignora o missed', () => {
    expect(areaUsed(view({ lost: [mon({ status: 'missed' })] }), route1)).toBe(false)
    expect(areaUsed(view({ lost: [mon({ status: 'failed' })] }), route1)).toBe(true)
    expect(areaUsed(view({ graveyard: [mon({ status: 'dead' })] }), route1)).toBe(true)
    expect(areaUsed(view({ party: [mon({})] }), route2)).toBe(false)
    // Inicial automático: usa a cidade, não a rota.
    expect(areaUsed(view({ party: [mon({ isStarter: true })] }), route1)).toBe(false)
    expect(areaUsed(view({ party: [mon({ isStarter: true, areaId: 'pallet-town' })] }), { id: 'pallet-town', kind: 'city' })).toBe(true)
  })
  it('ordena pela ordem do jogo', () => {
    const a = (id: string, order: number) => ({ id, name: id, kind: 'route', order, mapNode: null, pokeApiLocationId: null, bossesBefore: [] })
    expect(sortAreas([a('b', 3), a('a', 1), a('c', 2)]).map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })
})

describe('golpes', () => {
  it('sem golpes gravados, usa os 4 últimos aprendidos por nível', () => {
    const k = (move: string, level: number) => ({ move, name: move, type: 'normal', level })
    const known = [k('tackle', 1), k('sand-attack', 5), k('gust', 9), k('quick-attack', 13), k('tackle', 1), k('whirlwind', 15)]
    expect(defaultMoves(known)).toEqual(['sand-attack', 'gust', 'quick-attack', 'whirlwind'])
  })
})

describe('estatísticas', () => {
  it('conta capturas, mortes, chefes, áreas e shinies', () => {
    const v = view({
      party: [mon({ id: 'a', shiny: true })],
      box: [mon({ id: 'b', status: 'box' })],
      graveyard: [mon({ id: 'c', status: 'dead', shiny: true })],
      lost: [mon({ id: 'd', status: 'failed', shiny: true })],
      defeatedBosses: ['rival-1', 'brock'],
      visitedAreas: ['pallet-town', 'route-1'],
    })
    expect(runStats(v)).toEqual({ caught: 3, deaths: 1, bosses: 2, areas: 2, shinies: 2, lost: 1 })
  })
})

describe('variantes por inicial', () => {
  const p = (species: number, level: number) => ({ species, form: 0, level, moves: [], ability: null, item: null, teraType: null })
  const rival: BossBattle = {
    id: 'rival-cherrygrove',
    kind: 'rival',
    name: 'Silver',
    title: null,
    location: null,
    order: 1,
    badge: null,
    party: [p(158, 5)],
    levelCap: 5,
    verified: true,
    notes: null,
    versions: null,
    variants: [
      { starter: 'chikorita', party: [p(155, 5)], levelCap: 5, verified: true },
      { starter: 'cyndaquil', party: [p(158, 5)], levelCap: 5, verified: true },
      { starter: 'totodile', party: [p(152, 6)], levelCap: 6, verified: false },
    ],
  }

  it('mostra o time do inicial escolhido', () => {
    expect(chosenVariant(rival, 'totodile')?.starter).toBe('totodile')
    expect(bossTeam(rival, 'totodile')).toMatchObject({ levelCap: 6, verified: false })
    expect(bossTeam(rival, 'chikorita').party[0].species).toBe(155)
  })

  it('sem escolha (ou inicial sem variante) começa na primeira variante', () => {
    expect(chosenVariant(rival, null)?.starter).toBe('chikorita')
    expect(chosenVariant(rival, 'bulbasaur')?.starter).toBe('chikorita')
  })

  it('chefe sem variantes usa o time padrão', () => {
    const gym = { ...rival, variants: null }
    expect(chosenVariant(gym, 'chikorita')).toBeNull()
    expect(bossTeam(gym, 'chikorita').party[0].species).toBe(158)
  })
})

describe('evolveOptions', () => {
  const ev = (species: number, name: string, ways: EvolutionWay[]) => ({ species, name, ways, onEvolve: [], upcoming: [] })

  it('por nível: pronta só a partir do nível', () => {
    const ways = [{ method: 'level', level: 18 }]
    const pidgey = [ev(17, 'Pidgeotto', ways)]
    expect(evolveOptions(pidgey, 18)).toEqual([{ species: 17, form: 0, formId: null, name: 'Pidgeotto', ways, ready: true }])
    // Forma regional do destino (Raticate de Alola).
    expect(evolveOptions([{ ...ev(20, 'Raticate', [{ method: 'level', level: 20 }]), form: 1, formId: 10092 }], 20)[0]).toMatchObject({ form: 1, formId: 10092 })
    expect(evolveOptions(pidgey, 17)[0].ready).toBe(false)
    // Nível com outra condição também espera o nível (Burmy fêmea).
    expect(evolveOptions([ev(413, 'Wormadam', [{ method: 'level', level: 20, gender: 'female' }])], 19)[0].ready).toBe(false)
  })

  it('por pedra e por troca: sempre disponível', () => {
    const eevee = [ev(134, 'Vaporeon', [{ method: 'item', item: 'Water Stone' }]), ev(135, 'Jolteon', [{ method: 'item', item: 'Thunder Stone' }])]
    expect(evolveOptions(eevee, 5).map((o) => o.ready)).toEqual([true, true])
    expect(evolveOptions([ev(94, 'Gengar', [{ method: 'trade' }])], 30)[0].ready).toBe(true)
  })

  it('com dois jeitos, mostra os que servem no nível atual', () => {
    const slowpoke = [ev(80, 'X', [{ method: 'level', level: 37 }, { method: 'item', item: 'Y' }])]
    expect(evolveOptions(slowpoke, 10)[0]).toMatchObject({ ready: true, ways: [{ method: 'item' }] })
    expect(evolveOptions(slowpoke, 37)[0].ways).toHaveLength(2)
  })

  it('só o nível puro dispensa a explicação', () => {
    expect(onlyLevel({ method: 'level', level: 18, item: null, rain: false })).toBe(true)
    expect(onlyLevel({ method: 'level', level: 20, gender: 'female' })).toBe(false)
    expect(onlyLevel({ method: 'level', friendship: 220 })).toBe(false)
  })
})
