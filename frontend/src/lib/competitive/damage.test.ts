import { Generations } from '@smogon/calc'
import { describe, expect, it } from 'vitest'
import {
  applyPreset, battleOptions, chancePercent, conditionsIn, damagePercent, engineOf, formInBattle, freshBattle, freshConditions, freshSide, koSummary, presetOf, readBattle, sideIn, suggestMoves,
  type Conditions, type SideConditions,
} from './battle'
import { newSetup } from './build'
import { speciesOf } from './showdown'
import { duel, speeds, type Fighter, type MoveResult } from './damage'
import type { Build, Form, Kit, Move, Named, Rules } from './types'

// ---- Pokémon de verdade montados na hora: os números da espécie e do golpe vêm da tabela da geração ----

const rulesOf = (format: string): Rules => {
  const gen = engineOf(format) ?? 9
  const modern: Rules = {
    stats: 'modern', fixedLevel: null, pointsPerStat: gen < 6 ? 255 : 252, pointsTotal: 510, ivMax: 31, natures: true, abilities: true, items: true,
    shiny: true, genders: true, tera: gen === 9, dynamax: format === 'swsh', pp: true,
  }
  if (gen === 0) return { ...modern, stats: 'champions', fixedLevel: 50, pointsPerStat: 32, pointsTotal: 66, ivMax: 0, tera: false }
  if (format === 'lgpe') return { ...modern, stats: 'awakening', pointsPerStat: 200, pointsTotal: null, abilities: false, items: false }
  if (gen < 3) return { ...modern, stats: 'classic', pointsPerStat: 65535, pointsTotal: null, ivMax: 15, natures: false, abilities: false, items: gen === 2 }
  return modern
}

const abilities: Named<number>[] = [
  [5, 'Sturdy'], [11, 'Water Absorb'], [18, 'Flash Fire'], [26, 'Levitate'], [82, 'Gluttony'], [92, 'Skill Link'], [101, 'Technician'], [104, 'Mold Breaker'],
  [136, 'Multiscale'], [137, 'Toxic Boost'], [176, 'Stance Change'], [182, 'Pixilate'], [209, 'Disguise'], [281, 'Protosynthesis'], [293, 'Supreme Overlord'],
].map(([id, name]) => ({ id: id as number, name: name as string, effect: '' }))

const moveIds: Record<string, number> = {
  Earthquake: 89, 'Super Fang': 162, 'Hidden Power': 237, Endeavor: 283, 'Knock Off': 282, Fissure: 90, Counter: 68, Explosion: 153, 'Seismic Toss': 69,
  'Beat Up': 251, Magnitude: 222, 'Triple Kick': 167, 'Rage Fist': 889, Return: 216, 'Draco Meteor': 434, Protect: 182, 'Make It Rain': 874,
}
let next = 5000
/** Até a Gen 3 é o tipo que diz se o golpe é físico ou especial. */
const special = ['Fire', 'Water', 'Grass', 'Electric', 'Ice', 'Psychic', 'Dragon', 'Dark']
const move = (format: string, name: string, over: Partial<Move> = {}): Move => {
  const slug = name.toLowerCase().replace(/[^a-z]/g, '')
  const data = Generations.get((engineOf(format) || 9) as never).moves.get(slug as never)
  const category = data?.category ?? (data && name !== 'Protect' ? (special.includes(data.type) ? 'special' : 'physical') : 'status')
  return {
    id: (moveIds[name] ??= next++), name, type: data?.type.toLowerCase() ?? 'normal', class: category.toLowerCase(), power: data?.basePower || null,
    accuracy: 100, pp: 8, priority: 0, effect: '', ...over,
  }
}

type Options = Partial<Omit<Build, 'ability'>> & { ability?: string; side?: Partial<SideConditions>; stats?: number[] }

function mon(format: string, name: string, { ability, side, stats, ...build }: Options = {}): Fighter {
  const gen = Generations.get((engineOf(format) || 9) as never)
  const key = name.toLowerCase().replace(/[^a-z]/g, '')
  const species = gen.species.get((key === 'aegislash' ? 'aegislashshield' : key) as never)!
  const b = species.baseStats
  const form: Form = {
    formId: 0, key, name, types: species.types.map((t) => t.toLowerCase()), stats: stats ?? [b.hp, b.atk, b.def, b.spa, b.spd, b.spe], abilities: abilities.map((a) => ({ id: a.id, hidden: false })),
    genders: ['male', 'female'], moves: [], olderMoves: [], items: [], mega: false, from: [], gigantamax: false,
  }
  const rules = rulesOf(format)
  const kit: Kit = {
    format, generation: gen.num || 9, speciesId: 1, speciesName: name, canEvolve: false, rules, forms: [form], moves: [], abilities, types: [], typeChart: {},
    items: build.item ? [{ id: build.item, name: gen.items.get(build.item as never)?.name ?? build.item, effect: '' }] : [],
  }
  const setup = newSetup(kit)
  return {
    kit, extra: null, side: { ...freshSide(), ...side },
    setup: { ...setup, build: { ...setup.build, level: rules.fixedLevel ?? 100, ...build, ability: abilities.find((a) => a.name === ability)?.id ?? null } },
  }
}

const evs = (over: Partial<Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>) => [over.hp, over.atk, over.def, over.spa, over.spd, over.spe].map((v) => v ?? 0)
function hit(a: Fighter, d: Fighter, name: string, field: Partial<Conditions> = {}, over: Partial<Move> = {}): MoveResult {
  return duel(a, d, [move(a.kit.format, name, over)], { ...freshConditions(), ...field }).results[0]
}
const range = (r: MoveResult) => (r.damage ? [r.damage.min, r.damage.max] : r.reason)
const chance = (r: MoveResult, n: number) => r.damage?.ko?.chances[n - 1]
/** 12.5 em vez de 0.125, com uma casa: como a calculadora do Showdown escreve. */
const percent = (r: MoveResult, n: number) => Math.round((chance(r, n) ?? 0) * 1000) / 10

// Valores publicados nos testes da calculadora do Showdown (smogon/damage-calc, calc/src/test/calc.test.ts).
describe('valores publicados da calculadora do Showdown', () => {
  it('Gen 1: Gengar no Chansey, e Light Screen', () => {
    expect(range(hit(mon('rb', 'Gengar'), mon('rb', 'Chansey'), 'Thunderbolt'))).toEqual([79, 94])
    const r = hit(mon('rb', 'Gengar'), mon('rb', 'Vulpix', { side: { lightScreen: true } }), 'Surf')
    expect(range(r)).toEqual([108, 128])
    expect([chance(r, 1), chance(r, 2), chance(r, 3)]).toEqual([0, 0, 1])
  })

  it('Gen 2: Leftovers e DVs', () => {
    const r = hit(mon('gs', 'Gengar'), mon('gs', 'Chansey', { item: 'leftovers' }), 'Dynamic Punch')
    expect(range(r)).toEqual([304, 358])
    expect([chance(r, 2), chance(r, 3)]).toEqual([0, 1])
    expect(r.damage?.ko?.after).toEqual(['leftovers'])
    const zapdos = mon('gs', 'Zapdos', { item: 'leftovers', ivs: [7, 14, 13, 15, 15, 15] })
    expect(range(hit(mon('gs', 'Aerodactyl'), zapdos, 'Ancient Power'))).toEqual([153, 180])
  })

  it('Gen 3: Focus Punch, imunidade por habilidade e golpe em área na dupla', () => {
    const chansey = mon('e', 'Chansey', { item: 'leftovers', nature: 'bold', points: evs({ hp: 252, def: 252 }) })
    const punch = hit(mon('e', 'Gengar', { nature: 'mild', points: evs({ atk: 100 }) }), chansey, 'Focus Punch')
    expect(range(punch)).toEqual([346, 408])
    expect(percent(punch, 2)).toBe(59)
    const blastoise = mon('e', 'Blastoise', { points: evs({ spa: 252 }) })
    const surf = hit(blastoise, mon('e', 'Cacturne'), 'Surf')
    expect(range(surf)).toEqual([88, 104])
    expect(percent(surf, 3)).toBe(76.6)
    const absorbed = hit(blastoise, mon('e', 'Cacturne', { ability: 'Water Absorb' }), 'Surf')
    expect([absorbed.damage, absorbed.reason, absorbed.blockedBy]).toEqual([null, null, 'Water Absorb'])
    expect(range(hit(mon('e', 'Gengar', { nature: 'modest', points: evs({ spa: 252 }) }), chansey, 'Blizzard', { doubles: true }))).toEqual([69, 82])
    const boom = hit(mon('e', 'Gengar', { nature: 'mild', points: evs({ atk: 100 }) }), chansey, 'Explosion', { doubles: true })
    expect(range(boom)).toEqual([578, 681])
    expect(boom.notes).toContain('once')
    expect(boom.damage?.ko?.chances).toEqual([0]) // quem usa cai: não existe um segundo
  })

  it('Gen 4: estágio, Choice Specs e Mold Breaker contra Levitate', () => {
    const gengar = mon('hgss', 'Gengar', { item: 'choicespecs', nature: 'timid', points: evs({ spa: 252 }), side: { boosts: [0, 0, 0, 1, 0, 0] }, ability: 'Levitate' })
    const chansey = mon('hgss', 'Chansey', { item: 'leftovers', nature: 'calm', points: evs({ hp: 252, spd: 252 }) })
    expect(range(hit(gengar, chansey, 'Focus Blast'))).toEqual([408, 482])
    const pinsir = { item: 'choiceband', nature: 'adamant', points: evs({ atk: 252 }) }
    expect(hit(mon('hgss', 'Pinsir', pinsir), gengar, 'Earthquake').damage).toBeNull()
    expect(range(hit(mon('hgss', 'Pinsir', { ...pinsir, ability: 'Mold Breaker' }), gengar, 'Earthquake'))).toEqual([528, 622])
  })

  it('Gen 5: Eviolite, Life Orb e estágios dos dois lados', () => {
    const gengar = mon('b2w2', 'Gengar', { item: 'lifeorb', nature: 'modest', points: evs({ spa: 252 }), side: { boosts: [0, 0, 0, 3, 0, 0] } })
    const r = hit(gengar, mon('b2w2', 'Chansey', { item: 'eviolite', points: evs({ hp: 100, spd: 100 }), side: { boosts: [0, 0, 0, 0, 1, 0] } }), 'Sludge Bomb')
    expect(range(r)).toEqual([204, 242])
    expect(percent(r, 3)).toBe(52.9)
  })

  it('Gen 7: Pixilate, granizo no fim do turno e Leftovers que não salva do golpe que derruba', () => {
    const sylveon = hit(mon('usum', 'Sylveon', { ability: 'Pixilate', points: evs({ spa: 252 }) }), mon('usum', 'Silvally'), 'Hyper Voice')
    expect(range(sylveon)).toEqual([165, 195])
    expect(sylveon.type).toBe('fairy')
    expect(percent(sylveon, 2)).toBe(99.6)
    const abomasnow = mon('usum', 'Abomasnow', { level: 55, item: 'choicespecs', points: evs({ spa: 252 }) })
    const hail = hit(abomasnow, mon('usum', 'Deerling', { points: evs({ hp: 36 }) }), 'Blizzard', { weather: 'Hail' })
    expect(range(hail)).toEqual([236, 278])
    expect(percent(hail, 1)).toBe(56.3)
    expect(hail.damage?.ko?.after).toEqual(['hail'])
    const kyurem = mon('usum', 'Kyurem', { item: 'choicespecs', points: evs({ spa: 252 }) })
    expect(percent(hit(kyurem, mon('usum', 'Jirachi', { item: 'leftovers' }), 'Earth Power'), 1)).toBe(12.5)
  })

  it('Gen 8: golpe múltiplo com Multiscale, Technician pelo peso', () => {
    const spear = hit(mon('swsh', 'Mamoswine'), mon('swsh', 'Dragonite', { ability: 'Multiscale' }), 'Icicle Spear')
    expect(range(spear)).toEqual([360, 430]) // só o primeiro dos 3 acertos pela metade
    expect([spear.hits, spear.hitOptions]).toEqual([3, [2, 3, 4, 5]])
    const kick = hit(mon('bdsp', 'Ambipom', { level: 50, ability: 'Technician' }), mon('bdsp', 'Blissey', { level: 50, points: evs({ hp: 252 }) }), 'Low Kick')
    expect(range(kick)).toEqual([272, 320])
  })

  it('Gen 9: Supreme Overlord pelos aliados que caíram', () => {
    const kingambit = (fainted: number) => mon('sv', 'Kingambit', { ability: 'Supreme Overlord', side: { fainted } })
    const none = hit(kingambit(0), mon('sv', 'Aggron'), 'Iron Head')
    expect(range(none)).toEqual([67, 79])
    expect(percent(none, 4)).toBe(91.2)
    expect(range(hit(kingambit(5), mon('sv', 'Aggron'), 'Iron Head'))).toEqual([100, 118])
  })
})

// A fórmula, na mão. Base = ⌊⌊⌊2·nível/5 + 2⌋ · força · ataque / defesa⌋ / 50⌋ + 2; depois os fatores, na ordem do jogo.
describe('contas na mão', () => {
  const base = (level: number, power: number, attack: number, defense: number) =>
    Math.floor(Math.floor((Math.floor((2 * level) / 5 + 2) * power * attack) / defense) / 50) + 2
  /** Arredonda com o meio para baixo, como os jogos desde a Gen 5. */
  const down = (v: number) => Math.ceil(v - 0.5)
  const modern = (b: number, roll: number, ...factors: number[]) => factors.reduce((v, f) => (f === 1.5 || f === 1.3 ? down(v * f) : Math.floor(v * f)), Math.floor((b * roll) / 100))

  it('o exemplo da Bulbapedia: Ice Fang do Glaceon (123 de Ataque) no Garchomp (163 de Defesa), nível 75', () => {
    const glaceon = mon('dp', 'Glaceon', { level: 75, points: evs({ atk: 28 }) })
    const garchomp = mon('dp', 'Garchomp', { level: 75, ivs: [31, 31, 21, 31, 31, 31] })
    const r = hit(glaceon, garchomp, 'Ice Fang')
    expect(base(75, 65, 123, 163)).toBe(33)
    expect(range(r)).toEqual([168, 196])
  })

  it('Scarlet/Violet: Garchomp adamant de Choice Band no Dragonite, Tera e crítico', () => {
    // Nível 50: Ataque ⌊(130 + 15 + 31/2 + 32 + 5)⌋ × 1,1 = 200 × 1,5 (Choice Band) = 300; Defesa do Dragonite 115.
    const chomp = (side = {}) => mon('sv', 'Garchomp', { level: 50, nature: 'adamant', item: 'choiceband', tera: 'dragon', points: evs({ atk: 252 }), side })
    const target = mon('sv', 'Dragonite', { level: 50 })
    const b = base(50, 80, 300, 115)
    expect(range(hit(chomp(), target, 'Dragon Claw'))).toEqual([modern(b, 85, 1.5, 2), modern(b, 100, 1.5, 2)])
    expect(range(hit(chomp({ tera: true }), target, 'Dragon Claw'))).toEqual([modern(b, 85, 2, 2), modern(b, 100, 2, 2)])
    const crit = down(b * 1.5)
    expect(range(hit(chomp(), target, 'Dragon Claw', { crit: true }))).toEqual([modern(crit, 85, 1.5, 2), modern(crit, 100, 1.5, 2)])
    expect(hit(chomp(), target, 'Dragon Claw').damage?.rolls[0]).toHaveLength(16)
  })

  it('Emerald: chuva, queimado e dupla mexem nos fatores certos', () => {
    // Nível 100, 31 IVs, sem EVs: Blastoise Esp. 206; Arcanine Def. Esp. 196. Na Gen 3 o clima entra antes do + 2.
    const r = hit(mon('e', 'Blastoise'), mon('e', 'Arcanine'), 'Surf', { weather: 'Rain' })
    const b = Math.floor((Math.floor(Math.floor((42 * 95 * 206) / 196) / 50) * 3) / 2) + 2
    const all = (roll: number) => Math.floor((Math.floor((b * 3) / 2) * 2 * roll) / 100)
    expect(range(r)).toEqual([all(85), all(100)])
    const slam = (status: 'brn' | null) => range(hit(mon('e', 'Snorlax', { side: { status } }), mon('e', 'Mew'), 'Body Slam')) as number[]
    expect(slam('brn')[1]).toBeLessThan(slam(null)[1] * 0.52)
  })

  it('Champions: nível 50, pontos no lugar de EVs, e item que o pacote ainda não tem', () => {
    // Ataque do Garchomp: 130 + 20 + 32 = 182, com Adamant 200. Defesa do Kingambit: 120 + 20 = 140.
    const chomp = (item: string | null) => mon('champions', 'Garchomp', { nature: 'adamant', points: [0, 32, 0, 0, 0, 0], item })
    const target = mon('champions', 'Kingambit')
    const plain = base(50, 100, 200, 140)
    expect(range(hit(chomp(null), target, 'Earthquake'))).toEqual([modern(plain, 85, 1.5, 2), modern(plain, 100, 1.5, 2)])
    const band = base(50, 100, 300, 140)
    expect(range(hit(chomp('choiceband'), target, 'Earthquake'))).toEqual([modern(band, 85, 1.5, 2), modern(band, 100, 1.5, 2)])
  })

  it("Let's Go: AVs somam no atributo e a força é a do jogo", () => {
    // Nível 50, 31 IVs, neutro: Esp. do Venusaur ⌊120 × 1,1⌋ + 200 = 332; Def. Esp. do Blastoise ⌊125 × 1,1⌋ = 137.
    const venusaur = mon('lgpe', 'Venusaur', { level: 50, points: evs({ spa: 200 }) })
    const blastoise = mon('lgpe', 'Blastoise', { level: 50 })
    const b = base(50, 200, 332, 137)
    expect(range(hit(venusaur, blastoise, 'Solar Beam', {}, { power: 200 }))).toEqual([modern(b, 85, 1.5, 2), modern(b, 100, 1.5, 2)])
  })
})

describe('regras que a tela promete', () => {
  it('sem número quando a conta não é confiável', () => {
    const a = mon('usum', 'Machamp')
    const d = mon('usum', 'Mew')
    expect(['Fissure', 'Counter', 'Magnitude', 'Beat Up', 'Protect'].map((m) => range(hit(a, d, m)))).toEqual(['ohko', 'reactive', 'random', 'party', 'status'])
    expect(range(hit(a, d, 'Golpe Que Não Existe', {}, { class: 'physical', power: 80 }))).toBe('unknown')
    const zangoose = mon('champions', 'Zangoose', { ability: 'Toxic Boost', side: { status: 'tox' } })
    expect(range(hit(zangoose, mon('champions', 'Garchomp'), 'Facade'))).toBe('unknown')
  })

  it('Super Fang e Endeavor pelo HP atual', () => {
    const d = mon('sv', 'Garchomp', { level: 50, side: { hp: 0.5 } }) // 183 de HP
    const fang = hit(mon('sv', 'Raticate', { level: 50 }), d, 'Super Fang')
    expect(range(fang)).toEqual([46, 46]) // 92 agora
    expect(fang.damage?.ko).toBeNull()
    expect(hit(mon('sv', 'Raticate'), mon('sv', 'Gengar'), 'Super Fang').damage).toBeNull()
    expect(range(hit(mon('rb', 'Raticate', { level: 50 }), mon('rb', 'Gengar', { level: 50 }), 'Super Fang'))).toEqual([83, 83]) // na Gen 1 acerta fantasma
    const weak = mon('sv', 'Raticate', { level: 50, side: { hp: 0.1 } })
    expect(range(hit(weak, mon('sv', 'Garchomp', { level: 50 }), 'Endeavor'))).toEqual([170, 170])
  })

  it('Hidden Power sai do tipo e da força dos IVs', () => {
    const a = mon('e', 'Alakazam', { ivs: [31, 0, 30, 31, 31, 31] })
    const r = hit(a, mon('e', 'Salamence'), 'Hidden Power', {}, { class: 'special', power: null })
    expect(r.type).toBe('ice')
    expect(r.damage?.min).toBeGreaterThan(0)
  })

  it('o que muda do primeiro uso para os outros', () => {
    const dragonite = mon('sv', 'Dragonite', { level: 50, ability: 'Multiscale' })
    const shard = hit(mon('sv', 'Mamoswine', { level: 50 }), dragonite, 'Ice Shard')
    // O segundo já bate cheio: cai em menos usos do que repetir o primeiro.
    const first = shard.damage!.max
    expect(first * 2).toBeLessThan(166)
    expect(chance(shard, 2)).toBeGreaterThan(0)
    const latios = mon('sv', 'Latios', { level: 50, nature: 'modest', points: evs({ spa: 252 }) })
    const meteor = hit(latios, mon('sv', 'Blissey', { level: 50 }), 'Draco Meteor')
    expect(chance(meteor, 4)).toBeLessThan(1) // −2 a cada uso
    expect(chance(meteor, 4)).toBeLessThan(chance(hit(latios, mon('sv', 'Blissey', { level: 50 }), 'Outrage', {}, { class: 'special', power: 130 }), 4)!)
  })

  it('Focus Sash e Sturdy seguram só com o HP cheio, e só um acerto', () => {
    const chomp = mon('sv', 'Garchomp', { level: 50, nature: 'adamant', item: 'choiceband', points: evs({ atk: 252 }) })
    const sash = (hp: number) => mon('sv', 'Pikachu', { level: 50, item: 'focussash', side: { hp } })
    const r = hit(chomp, sash(1), 'Earthquake')
    expect(r.notes).toContain('sash')
    expect(r.damage?.ko?.chances).toEqual([0, 1])
    expect(hit(chomp, sash(0.9), 'Earthquake').damage?.ko?.chances).toEqual([1])
    const areia = duel(chomp, sash(1), [move('sv', 'Earthquake')], { ...freshConditions(), weather: 'Sand' }).results[0]
    expect(areia.damage?.ko?.chances).toEqual([1]) // sobra 1 de HP e a areia termina
    const spear = hit(mon('sv', 'Mamoswine', { ability: 'Skill Link', points: evs({ atk: 252 }) }), mon('sv', 'Garchomp', { ability: 'Sturdy' }), 'Icicle Spear')
    expect([spear.hits, spear.hitOptions, spear.damage?.ko?.chances]).toEqual([5, null, [1]])
  })

  it('Sitrus Berry cura no meio, e o Knock Off a tira antes', () => {
    const chomp = mon('sv', 'Garchomp', { level: 50 })
    const target = (item: string | null) => mon('sv', 'Dondozo', { level: 50, item })
    const uses = (r: MoveResult) => r.damage!.ko!.chances.findIndex((c) => c > 0) + 1
    const claw = [hit(chomp, target(null), 'Dragon Claw'), hit(chomp, target('sitrusberry'), 'Dragon Claw')]
    expect(uses(claw[1])).toBeGreaterThan(uses(claw[0]))
    expect(claw[1].damage?.ko?.after).toEqual(['berry'])
    expect(hit(chomp, target('sitrusberry'), 'Knock Off').damage?.ko?.after).toEqual([])
  })

  it('Aegislash bate em lâmina e apanha em escudo; o disfarce do Mimikyu segura um', () => {
    const own = mon('sv', 'Aegislash', { level: 50, ability: 'Stance Change', stats: [60, 50, 140, 50, 140, 60] })
    const blade: Form = { ...own.kit.forms[0], formId: 1, key: 'aegislashblade', stats: [60, 140, 50, 140, 50, 60], from: [0] }
    const aegislash = { ...own, kit: { ...own.kit, forms: [own.kit.forms[0], blade] } }
    const mew = mon('sv', 'Mew', { level: 50 })
    expect(hit(aegislash, mew, 'Shadow Ball').damage!.max).toBeGreaterThan(hit(own, mew, 'Shadow Ball').damage!.max * 1.8)
    expect(range(hit(mew, aegislash, 'Shadow Ball'))).toEqual(range(hit(mew, own, 'Shadow Ball')))
    const mimikyu = hit(mew, mon('sv', 'Mimikyu', { level: 50, ability: 'Disguise' }), 'Shadow Ball')
    expect(mimikyu.notes).toContain('absorbed')
    expect(mimikyu.damage?.ko).toBeNull()
  })

  it('Dynamax: Max Move, HP maior e o nome certo', () => {
    const chomp = mon('swsh', 'Garchomp', { level: 50, side: { dynamax: true } })
    const target = mon('swsh', 'Togekiss', { level: 50, dynamaxLevel: 10, side: { dynamax: true } })
    const { results, hp } = duel(chomp, target, [move('swsh', 'Stone Edge'), move('swsh', 'Protect')], freshConditions())
    expect(results[0].name).toBe('Max Rockfall')
    expect(hp).toEqual({ current: 320, max: 320 }) // 160 × 2
    expect(results[1].reason).toBe('status')
  })

  it('Ogerpon e Terapagos terastalizam com o tipo e a habilidade deles', () => {
    const ogerpon = (tera: boolean) => mon('sv', 'Ogerpon-Hearthflame', { level: 50, tera: 'grass', side: { tera } })
    const target = mon('sv', 'Mew', { level: 50 })
    // Fogo: STAB de 1,5 vira 2, e a Tera ainda sobe o Ataque em 1.
    const [before, after] = [false, true].map((t) => hit(ogerpon(t), target, 'Flare Blitz').damage!.max)
    expect(after / before).toBeCloseTo((2 / 1.5) * 1.5, 1)
  })

  it('velocidade com Scarf, Tailwind, paralisia e estágio', () => {
    const chomp = (build: Options = {}) => mon('sv', 'Garchomp', { level: 50, ...build }) // 122
    const field = freshConditions()
    expect(speeds(chomp(), chomp({ item: 'choicescarf' }), field)).toEqual([122, 183])
    expect(speeds(chomp({ side: { tailwind: true } }), chomp({ side: { status: 'par' } }), field)).toEqual([244, 61])
    expect(speeds(chomp({ side: { boosts: [0, 0, 0, 0, 0, -1] } }), chomp(), field)).toEqual([81, 122])
    expect(speeds(mon('e', 'Salamence'), mon('e', 'Salamence', { side: { status: 'par' } }), field)[1]).toBe(Math.floor(236 / 4))
  })
})

describe('condições e adversário', () => {
  it('cada formato tem só o que existe nele', () => {
    expect(engineOf('za')).toBeNull()
    expect(engineOf('pla')).toBeNull()
    expect(engineOf('champions')).toBe(0)
    expect(battleOptions('rb')).toMatchObject({ weathers: [], terrains: [], doubles: false, special: true })
    expect(battleOptions('sv').weathers).toEqual(['Sun', 'Rain', 'Sand', 'Snow'])
    expect(battleOptions('usum').weathers).toContain('Heavy Rain')
    const kept: Conditions = { ...freshConditions(), weather: 'Hail', terrain: 'Psychic', doubles: true }
    expect(conditionsIn('sv', kept).weather).toBe('Snow') // granizo virou neve
    expect(conditionsIn('hgss', kept)).toMatchObject({ weather: 'Hail', terrain: null, doubles: true })
    expect(conditionsIn('rb', kept)).toMatchObject({ weather: null, doubles: false })
    const red = mon('rb', 'Mew')
    expect(sideIn(red.kit, { ...freshSide(), boosts: [0, 0, 0, 2, -1, 0], tera: true, helpingHand: true }, false)).toMatchObject({
      boosts: [0, 0, 0, 2, 2, 0], tera: false, helpingHand: false,
    })
  })

  it('pontos de partida em cada sistema de pontos', () => {
    const sv = mon('sv', 'Garchomp')
    const wall = applyPreset(sv.kit, sv.setup, 'physicalWall')
    expect([wall.build.points, wall.build.nature]).toEqual([[252, 0, 252, 0, 4, 0], 'impish'])
    expect(presetOf(sv.kit, wall)).toBe('physicalWall')
    expect(presetOf(sv.kit, { ...wall, build: { ...wall.build, points: [1, 0, 0, 0, 0, 0] } })).toBeNull()
    expect(applyPreset(sv.kit, sv.setup, 'attacker').build).toMatchObject({ points: [4, 252, 0, 0, 0, 252], nature: 'adamant' })
    const champions = mon('champions', 'Gengar')
    expect(applyPreset(champions.kit, champions.setup, 'attacker').build).toMatchObject({ points: [2, 0, 0, 32, 0, 32], nature: 'modest' })
    const red = mon('rb', 'Mew')
    expect(applyPreset(red.kit, red.setup, 'specialWall').build).toMatchObject({ points: [65535, 0, 65535, 65535, 65535, 0], nature: null })
  })

  it('golpes sugeridos: fortes, do tipo dele primeiro e sem os que derrubam quem usa', () => {
    const f = mon('sv', 'Garchomp')
    const list = ['Earthquake', 'Dragon Claw', 'Outrage', 'Stone Edge', 'Fire Fang', 'Protect', 'Draco Meteor'].map((n) => move('sv', n))
    const boom = move('sv', 'Explosion', { effect: 'Hits adjacent Pokemon. The user faints.' })
    const kit = { ...f.kit, moves: [...list, boom], forms: [{ ...f.kit.forms[0], moves: [...list, boom].map((m) => m.id) }] }
    const names = suggestMoves(kit, f.setup).map((id) => kit.moves.find((m) => m.id === id)?.name)
    expect(names).toEqual(['Earthquake', 'Outrage', 'Stone Edge', 'Fire Fang'].sort((a, b) => names.indexOf(a) - names.indexOf(b)))
    expect(new Set(names.slice(0, 2))).toEqual(new Set(['Earthquake', 'Outrage']))
  })

  it('guarda e lê de volta; campo estragado volta ao normal', () => {
    const foe = mon('sv', 'Dragonite')
    const battle = {
      ...freshBattle(445), foe: { ...foe.setup, speciesId: 149, name: 'Parede' }, foeSide: { ...freshSide(), hp: 0.5, reflect: true },
      field: { ...freshConditions(), weather: 'Rain' as const, hits: { 333: 5 } },
    }
    expect(readBattle(JSON.parse(JSON.stringify(battle)), 445)).toEqual(battle)
    // As minhas condições eram do Garchomp: noutro Pokémon começam do zero.
    const mine = { ...battle, mine: { speciesId: 445, side: { ...freshSide(), status: 'brn' as const } } }
    expect(readBattle(mine, 445).mine.side.status).toBe('brn')
    expect(readBattle(mine, 6).mine).toEqual({ speciesId: 6, side: freshSide() })
    const broken = readBattle({ foe: { speciesId: 'x' }, foeSide: { hp: -3, boosts: [9, 'a'], status: 'zzz' }, field: { weather: 'Lava', hits: { a: 2, 5: 99 } } }, 1)
    expect(broken).toEqual(freshBattle(1))
    expect(readBattle(null, 1)).toEqual(freshBattle(1))
    expect(JSON.stringify(battle).length).toBeLessThan(2000)
  })

  it('a forma na luta: Mega com a pedra e Terapagos na Tera', () => {
    const f = mon('oras', 'Garchomp', { item: 'garchompite' })
    const mega: Form = { ...f.kit.forms[0], formId: 77, key: 'garchompmega', mega: true, from: [0], items: ['garchompite'] }
    const kit = { ...f.kit, forms: [f.kit.forms[0], mega] }
    expect(formInBattle(kit, f.setup, { form: 77, tera: false }).key).toBe('garchompmega')
    const without = { ...f.setup, build: { ...f.setup.build, item: null } }
    expect(formInBattle(kit, without, { form: 77, tera: false }).key).toBe('garchomp')
  })

  it('o nocaute em palavras', () => {
    expect(koSummary([0, 0.25, 1])).toEqual({ uses: 2, chance: 0.25, sure: 3 })
    expect(koSummary([1])).toEqual({ uses: 1, chance: 1, sure: 1 })
    expect(koSummary([0, 0, 0])).toBeNull()
    expect([chancePercent(0.0001), chancePercent(0.99995), chancePercent(1), damagePercent(199, 200), damagePercent(1999, 2000)]).toEqual([0.1, 99.9, 100, 99.5, 99.9])
  })

  it('de quem é o texto colado', () => {
    const row = (speciesId: number, key: string, name: string, formId = 0) => ({ speciesId, formId, key, name })
    const list = [row(6, 'charizard', 'Charizard'), row(137, 'porygon', 'Porygon'), row(479, 'rotomwash', 'Rotom-Wash', 10009), row(250, 'hooh', 'Ho-Oh')]
    expect(speciesOf('Fogo (Charizard-Mega-X) (M) @ Charizardite X\nAbility: Blaze', list).row?.speciesId).toBe(6)
    expect(speciesOf('Rotom-Wash @ Leftovers', list).row?.formId).toBe(10009)
    expect(speciesOf('Ho-Oh', list).row?.speciesId).toBe(250)
    expect(speciesOf('Porygon2 @ Eviolite', list)).toEqual({ row: null, name: 'Porygon2' })
    expect(speciesOf('  ', list)).toEqual({ row: null, name: '' })
  })
})
