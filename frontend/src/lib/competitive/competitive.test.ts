import { describe, expect, it } from 'vitest'
import vectors from './stat-vectors.json'
import { battleForms, battleStats, coverage, defenseChart, dynamaxHp, formById, reviewNotes } from './analysis'
import { convertSetup, loadDraft, newSetup, sameSetup, saveDraft, withForm, withItem } from './build'
import { calcStats, classicDvs, hiddenPowerType, isShinyByDvs, natureEffect, NATURES, setIv, setPoint, shinyDvs } from './stats'
import { fromShowdown, toShowdown } from './showdown'
import type { Catalog, Form, Kit, Move, Rules, Setup, StatSystem } from './types'

// ---- Um kit pequeno, com os números de verdade do Abomasnow ----

const rules = (over: Partial<Rules> = {}): Rules => ({
  stats: 'modern', fixedLevel: null, pointsPerStat: 252, pointsTotal: 510, ivMax: 31, natures: true, abilities: true, items: true,
  shiny: true, genders: true, tera: true, dynamax: false, pp: true, ...over,
})
const champions = rules({ stats: 'champions', fixedLevel: 50, pointsPerStat: 32, pointsTotal: 66, ivMax: 0, tera: false })
const classic = rules({ stats: 'classic', pointsPerStat: 65535, pointsTotal: null, ivMax: 15, natures: false, abilities: false, tera: false, genders: false })

const move = (id: number, name: string, type: string, cls: string, power: number | null = null): Move => ({
  id, name, type, class: cls, power, accuracy: 100, pp: 8, priority: 0, effect: '',
})
const blizzard = move(59, 'Blizzard', 'ice', 'special', 110)
const gigaDrain = move(202, 'Giga Drain', 'grass', 'special', 75)
const earthquake = move(89, 'Earthquake', 'ground', 'physical', 100)
const protect = move(182, 'Protect', 'normal', 'status')
const spore = move(147, 'Spore', 'grass', 'status')

const form = (over: Partial<Form>): Form => ({
  formId: 0, key: 'abomasnow', name: 'Abomasnow', types: ['grass', 'ice'], stats: [90, 92, 75, 92, 85, 60],
  abilities: [{ id: 117, hidden: false }, { id: 43, hidden: true }], genders: ['male', 'female'], moves: [59, 202, 89, 182], olderMoves: [],
  items: [], mega: false, from: [], gigantamax: false, ...over,
})
const chartRow = (...pairs: [string, number][]) => Object.fromEntries(pairs)
const kit = (over: Partial<Kit> = {}): Kit => ({
  format: 'sv', generation: 9, speciesId: 460, speciesName: 'Abomasnow', canEvolve: false, rules: rules(),
  forms: [
    form({}),
    form({
      formId: 10060, key: 'abomasnowmega', name: 'Abomasnow-Mega', stats: [90, 132, 105, 132, 105, 30],
      abilities: [{ id: 117, hidden: false }], moves: [], items: ['abomasite'], mega: true, from: [0],
    }),
  ],
  moves: [blizzard, earthquake, gigaDrain, protect],
  items: ['Abomasite', 'Choice Scarf', 'Assault Vest', 'Leftovers', 'Eviolite', 'Air Balloon'].map((name) => ({ id: name.toLowerCase().replace(' ', ''), name, effect: '' })),
  abilities: [{ id: 117, name: 'Snow Warning', effect: '' }, { id: 43, name: 'Soundproof', effect: '' }],
  types: ['fire', 'water', 'grass', 'ice', 'ground', 'flying', 'steel', 'normal'],
  typeChart: {
    fire: chartRow(['grass', 2], ['ice', 2], ['fire', 0.5], ['water', 0.5], ['steel', 2]),
    water: chartRow(['fire', 2], ['ground', 2], ['grass', 0.5], ['water', 0.5]),
    grass: chartRow(['water', 2], ['ground', 2], ['grass', 0.5], ['fire', 0.5], ['flying', 0.5], ['steel', 0.5]),
    ice: chartRow(['grass', 2], ['ground', 2], ['flying', 2], ['fire', 0.5], ['water', 0.5], ['ice', 0.5], ['steel', 0.5]),
    ground: chartRow(['fire', 2], ['steel', 2], ['flying', 0], ['grass', 0.5]),
    flying: chartRow(['grass', 2], ['steel', 0.5]),
    steel: chartRow(['ice', 2], ['fire', 0.5], ['water', 0.5], ['steel', 0.5]),
    normal: chartRow(['steel', 0.5]),
  },
  ...over,
})
const catalog: Catalog = { moves: [spore], abilities: [{ id: 37, name: 'Huge Power', effect: '' }] }
const setupWith = (k: Kit, build: Partial<Setup['build']>, formId = 0): Setup => {
  const s = newSetup(k, formId)
  return { ...s, build: { ...s.build, ...build } }
}

describe('atributos', () => {
  it('bate com o PKHeX em todas as contas', () => {
    expect(vectors.length).toBeGreaterThan(150)
    for (const v of vectors)
      expect({ v, got: calcStats(v.stats as StatSystem, v.base, { ...v, nature: NATURES[v.nature] }) }).toEqual({ v, got: v.expected })
  })

  it('Champions: os números da tela do Showdown', () => {
    const base = [90, 92, 75, 92, 85, 60]
    const none = { level: 50, points: [0, 0, 0, 0, 0, 0], ivs: [0, 0, 0, 0, 0, 0], nature: 'serious' }
    expect(calcStats('champions', base, none)).toEqual([165, 112, 95, 112, 105, 80])
    expect(calcStats('champions', base, { ...none, points: [32, 0, 0, 32, 2, 0], nature: 'modest' })).toEqual([197, 100, 95, 158, 107, 80])
  })

  it('natureza', () => {
    expect(natureEffect('timid')).toEqual({ up: 5, down: 1 })
    expect(natureEffect('modest')).toEqual({ up: 3, down: 1 })
    expect(natureEffect('careful')).toEqual({ up: 4, down: 3 })
    expect(natureEffect('serious')).toBeNull()
    expect(natureEffect(null)).toBeNull()
  })

  it('pontos param no limite do atributo e no total', () => {
    expect(setPoint(champions, [32, 32, 0, 0, 0, 0], 5, 32)).toEqual([32, 32, 0, 0, 0, 2])
    expect(setPoint(champions, [0, 0, 0, 0, 0, 0], 0, 99)[0]).toBe(32)
    expect(setPoint(rules(), [252, 252, 0, 0, 0, 0], 2, Number.NaN)[2]).toBe(0)
    expect(setPoint(classic, [0, 0, 0, 0, 0, 0], 4, 100)).toEqual([0, 0, 0, 100, 100, 0])
  })

  it('DVs: HP e Especial derivados, shiny e Hidden Power', () => {
    expect(classicDvs([0, 15, 15, 15, 15, 15])[0]).toBe(15)
    expect(setIv(classic, classicDvs([0, 15, 15, 15, 15, 15]), 1, 14)).toEqual([7, 14, 15, 15, 15, 15])
    expect(isShinyByDvs(shinyDvs(true))).toBe(true)
    expect(isShinyByDvs(shinyDvs(false))).toBe(false)
    expect(hiddenPowerType('modern', [31, 31, 31, 31, 31, 31])).toBe('dark')
    expect(hiddenPowerType('modern', [31, 0, 30, 31, 31, 31])).toBe('ice') // Atk 0 e Def 30
    expect(hiddenPowerType('classic', [0, 15, 13, 15, 15, 15])).toBe('ice')
  })
})

describe('na batalha', () => {
  it('item e habilidade mudam o atributo final', () => {
    const k = kit()
    const scarf = battleStats(k, setupWith(k, { item: 'choicescarf' }).build, k.forms[0])
    expect(scarf.raw[5]).toBe(80)
    expect(scarf.final[5]).toBe(120)
    expect(battleStats(k, setupWith(k, { item: 'eviolite' }).build, k.forms[0]).effects).toEqual([])
    expect(battleStats(kit({ canEvolve: true }), setupWith(k, { item: 'eviolite' }).build, k.forms[0]).effects).toHaveLength(2)
    expect(battleStats(k, setupWith(k, { ability: 37 }).build, k.forms[0]).final[1]).toBe(2 * 112)
    expect(dynamaxHp(166, 10)).toBe(332)
  })

  it('a Mega só com a pedra certa', () => {
    const k = kit({ rules: champions, format: 'champions' })
    expect(battleForms(k, setupWith(k, { item: 'leftovers' }))).toEqual([])
    expect(battleForms(k, setupWith(k, { item: 'abomasite' })).map((f) => f.name)).toEqual(['Abomasnow-Mega'])
    expect(battleForms(kit({ rules: rules({ items: false }) }), newSetup(k))).toHaveLength(1) // Let's Go: sem item
  })

  it('fraquezas com tipos, Tera, habilidade e Air Balloon', () => {
    const k = kit()
    const f = (over: Partial<Setup['build']>, tera = false) =>
      Object.fromEntries(defenseChart(k, setupWith(k, over).build, k.forms[0], tera).map((d) => [d.type, d.factor]))
    expect(f({}).fire).toBe(4)
    expect(f({}).ground).toBe(0.5)
    expect(f({ tera: 'water' }, true).fire).toBe(0.5)
    expect(f({ tera: 'stellar' }, true).fire).toBe(4)
    expect(f({ ability: 47 }).fire).toBe(2) // Thick Fat
    expect(f({ ability: 26 }).ground).toBe(0) // Levitate
    expect(f({ item: 'airballoon' }).ground).toBe(0)
  })

  it('cobertura: o melhor golpe de ataque contra cada tipo', () => {
    const k = kit()
    expect(coverage(k, setupWith(k, { moves: [182, 0, 0, 0] }).build)).toEqual([])
    const by = Object.fromEntries(coverage(k, setupWith(k, { moves: [59, 89, 182, 0] }).build).map((c) => [c.type, c]))
    expect(by.flying).toEqual({ type: 'flying', best: 2, by: ['Blizzard'] })
    expect(by.steel.by).toEqual(['Earthquake'])
    expect(by.water.best).toBe(1)
    const only = Object.fromEntries(coverage(k, setupWith(k, { moves: [59, 0, 0, 0] }).build).map((c) => [c.type, c.best]))
    expect(only.water).toBe(0.5)
  })

  it('o que vale conferir', () => {
    const k = kit()
    const keys = (over: Partial<Setup['build']>) => reviewNotes(k, setupWith(k, over), catalog).map((n) => n.key)
    expect(keys({ moves: [59, 182, 0, 0], item: 'assaultvest' })).toContain('assaultVestStatus')
    expect(keys({ moves: [59, 0, 0, 0], nature: 'adamant' })).toEqual(expect.arrayContaining(['natureLowersAttack', 'natureRaisesUnused']))
    expect(keys({ moves: [147, 0, 0, 0] })).toEqual(expect.arrayContaining(['moveNotLearned', 'noAttack']))
    expect(keys({ moves: [89, 0, 0, 0] })).toContain('noStab')
    expect(keys({ ability: 37 })).toContain('abilityNotOwn')
    expect(keys({ points: [252, 252, 252, 0, 0, 0] })).toContain('tooManyPoints')
    expect(keys({ moves: [59, 202, 89, 0], points: [4, 0, 0, 252, 0, 252] })).toEqual([])
  })
})

describe('montagem', () => {
  it('trocar de formato tira só o que não existe lá', () => {
    const sv = kit()
    const champ = kit({ format: 'champions', rules: champions, forms: [form({ moves: [59] })], items: kit().items.filter((i) => i.id !== 'assaultvest') })
    const from = setupWith(sv, { item: 'assaultvest', ability: 117, moves: [59, 89, 0, 0], points: [252, 0, 0, 0, 0, 0], level: 100, shiny: true, nature: 'modest' })
    const { setup, dropped } = convertSetup(from, sv.rules, champ)
    expect(dropped).toEqual(['item', 'moves', 'points', 'level'])
    expect(setup.build).toMatchObject({ item: null, ability: 117, moves: [59, 0, 0, 0], points: [0, 0, 0, 0, 0, 0], level: 50, shiny: true, nature: 'modest', tera: null })
    expect(convertSetup(from, sv.rules, sv)).toEqual({ setup: from, dropped: [] })
  })

  it('item que pede forma leva a forma junto, e a forma leva o item', () => {
    const k = kit({ forms: [form({ key: 'arceus', name: 'Arceus' }), form({ formId: 5, key: 'arceusfire', name: 'Arceus-Fire', items: ['flameplate'], moves: [59] })] })
    const start = setupWith(k, { moves: [59, 89, 147, 0] })
    const fire = withItem(k, start, 'flameplate')
    expect(fire.formId).toBe(5)
    expect(fire.build.moves).toEqual([59, 0, 147, 0]) // o Earthquake a forma não tem; o importado (Spore) fica
    expect(withItem(k, fire, 'leftovers').formId).toBe(0)
    expect(withForm(k, start, 5).build.item).toBe('flameplate')
    expect(withForm(k, withForm(k, start, 5), 0).build.item).toBeNull()
    expect(formById(k, 999).formId).toBe(0)
  })

  it('rascunho: por conta e por Pokémon; estragado não quebra', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    const draft = { ...newSetup(kit()), savedId: null }
    saveDraft('ana', 460, draft, store)
    expect(loadDraft('ana', 460, store)).toEqual(draft)
    expect(loadDraft('beto', 460, store)).toBeNull()
    expect(loadDraft('ana', 6, store)).toBeNull()
    data.set('traderock.competitive.ana.6', '{"format":"sv","build":{}}')
    expect(loadDraft('ana', 6, store)).toBeNull()
    saveDraft('ana', 460, null, store)
    expect(loadDraft('ana', 460, store)).toBeNull()
  })
})

describe('texto do Showdown', () => {
  it('ida e volta', () => {
    const k = kit()
    const s = setupWith(k, {
      nickname: 'Neve', gender: 'female', item: 'choicescarf', ability: 117, shiny: true, tera: 'water', nature: 'timid',
      points: [4, 0, 0, 252, 0, 252], ivs: [31, 0, 31, 31, 31, 31], moves: [59, 202, 89, 182],
    })
    const text = toShowdown(k, s)
    expect(text).toBe(
      ['Neve (Abomasnow) (F) @ Choice Scarf', 'Ability: Snow Warning', 'Level: 50', 'Shiny: Yes', 'Tera Type: Water', 'EVs: 4 HP / 252 SpA / 252 Spe',
        'Timid Nature', 'IVs: 0 Atk', '- Blizzard', '- Giga Drain', '- Earthquake', '- Protect'].join('\n'),
    )
    const back = fromShowdown(text, k, catalog)
    expect(back.ok && sameSetup(back.setup, s) && back.skipped.length === 0).toBe(true)
  })

  it('Champions: os pontos vão na linha EVs, sem IVs nem outro nível', () => {
    const k = kit({ format: 'champions', rules: champions })
    const r = fromShowdown('Abomasnow-Mega @ Abomasite\nAbility: Snow Warning\nLevel: 100\nEVs: 32 HP / 32 SpA / 2 SpD\nModest Nature\nIVs: 0 Atk\n- Blizzard', k, catalog)
    expect(r.ok && r.setup).toMatchObject({ formId: 0, build: { item: 'abomasite', level: 50, points: [32, 0, 0, 32, 2, 0], ivs: [0, 0, 0, 0, 0, 0] } })
    if (r.ok) expect(toShowdown(k, r.setup)).toContain('EVs: 32 HP / 32 SpA / 2 SpD')
  })

  it('combinação incomum entra; o que não existe é listado; outra espécie é recusada', () => {
    const k = kit()
    const r = fromShowdown('=== time ===\n\nAbomasnow @ Coisa\nAbility: Huge Power\n- Spore\n- Golpe Novo\n\nPikachu\n- Surf', k, catalog)
    expect(r.ok && r.setup.build).toMatchObject({ ability: 37, moves: [147, 0, 0, 0], item: null, level: 100 })
    expect(r.ok && r.skipped).toEqual([{ kind: 'item', text: 'Coisa' }, { kind: 'move', text: 'Golpe Novo' }])
    expect(fromShowdown('Pikachu @ Light Ball', k, catalog)).toEqual({ ok: false, error: 'otherSpecies', name: 'Pikachu' })
    expect(fromShowdown('  \n ', k, catalog)).toEqual({ ok: false, error: 'empty' })
  })

  it('Gens 1 e 2: Stat Exp e DVs no jeito do Showdown', () => {
    const k = kit({ format: 'gs', generation: 2, rules: classic })
    const full = newSetup(k)
    expect(toShowdown(k, full)).toBe('Abomasnow\nLevel: 50')
    const back = fromShowdown('Abomasnow\nEVs: 0 Atk\nIVs: 28 Atk', k, catalog)
    expect(back.ok && back.setup.build).toMatchObject({ points: [65535, 0, 65535, 65535, 65535, 65535], ivs: [7, 14, 15, 15, 15, 15] })
  })
})
