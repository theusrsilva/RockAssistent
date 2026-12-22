// A conta de dano, feita pela calculadora do Smogon (@smogon/calc, MIT), com os atributos e os números dos golpes da
// aba. Este arquivo puxa a tabela inteira dela: importe só com import() (ver useDamage).

import { Field, Generations, Move as CalcMove, Pokemon, Stats, calculate, toID, type Result } from '@smogon/calc'
import { abilityOf, battleStats } from './analysis'
import { engineOf, formInBattle, hasSwitch, type Conditions, type SideConditions } from './battle'
import { knockOuts, type Rolls } from './knockout'
import { HP, hiddenPowerType } from './stats'
import type { Catalog, Kit, Move, Setup } from './types'

export interface Fighter {
  kit: Kit
  setup: Setup
  extra: Catalog | null
  side: SideConditions
}

/** Por que não há número: a tela explica em vez de mostrar um palpite. */
export type Reason = 'status' | 'reactive' | 'ohko' | 'random' | 'party' | 'unknown' | 'dynamax'

export type NoteKey = 'baseOnly' | 'friendship' | 'absorbed' | 'zMove' | 'once' | 'sash' | 'sturdy'

export interface KnockOut {
  /** Chance de já ter caído depois de 1, 2, 3... usos do mesmo golpe (para quando chega a 100%). */
  chances: number[]
  /** O que mais entrou na conta no fim de cada turno (areia, Leftovers...). */
  after: string[]
}

export interface MoveResult {
  move: Move
  /** O nome do Max Move, quando o golpe vira um. */
  name: string
  /** O tipo com que ele saiu. */
  type: string
  damage: null | {
    min: number
    max: number
    /** Os valores possíveis de cada acerto, do menor ao maior (16; 39 nas Gens 1 e 2; 1 no dano fixo). */
    rolls: Rolls[]
    ko: KnockOut | null
  }
  reason: Reason | null
  /** Habilidade ou item que zerou o dano. */
  blockedBy: string | null
  /** Quantos acertos dá para escolher. */
  hitOptions: number[] | null
  hits: number
  notes: NoteKey[]
}

export interface Duel {
  results: MoveResult[]
  /** HP de quem apanha: o de agora e o máximo (com Dynamax). */
  hp: { current: number; max: number }
}

const COUNTER = 68
const ids = (...list: number[]) => new Set(list)
/** Devolvem o dano recebido: dependem do que o outro fez. */
const reactive = ids(COUNTER, 243, 368, 894, 117)
const ohko = ids(12, 32, 90, 329)
/** A força é sorteada ou depende de quantas vezes algo foi usado. */
const random = ids(149, 217, 222, 255, 376)
const BEAT_UP = 251
/** Tiram uma parte do HP atual: [golpe, o que sobra]. */
const halfHp = ids(162, 717, 877)
const ENDEAVOR = 283
/** O dano muda conforme o HP dele cai: a chance de nocaute em mais de um uso não sai de um número só. */
const byTargetHp = ids(162, 283, 362, 378, 462, 717, 877, 912)
/** A força sobe por algo que a tela não pergunta (outro golpe antes, aliado caído, usos seguidos...). */
const baseOnly = ids(99, 205, 210, 228, 279, 301, 371, 372, 419, 497, 496, 514, 558, 559, 707, 808, 854, 889, 909)
const friendship = ids(216, 218, 729, 741)
/** Só dá para usar uma vez: quem usa cai, gasta o item ou precisa ter acabado de entrar. */
const once = ids(120, 153, 252, 363, 374, 515, 660, 802)
const TRIPLE_KICK = 167
const HIDDEN_POWER = 237
const KNOCK_OFF = 282
/** Sobem o próprio ataque em todo uso. */
const selfBoost: Record<number, 'atk' | 'spa'> = { 612: 'atk', 800: 'spa', 871: 'spa', 905: 'spa' }
const PARADOX = ids(281, 282)
const STANCE_CHANGE = 176
const DISGUISE = 209
const TOXIC_BOOST = 137
const MAKE_IT_RAIN = 874
/** A Tera dá outra habilidade (e um tipo só) a cada máscara do Ogerpon, e a forma Stellar ao Terapagos. */
const teraForms: Record<string, { type: string; ability: string }> = {
  ogerpon: { type: 'Grass', ability: 'Embody Aspect (Teal)' },
  ogerponwellspring: { type: 'Water', ability: 'Embody Aspect (Wellspring)' },
  ogerponhearthflame: { type: 'Fire', ability: 'Embody Aspect (Hearthflame)' },
  ogerponcornerstone: { type: 'Rock', ability: 'Embody Aspect (Cornerstone)' },
  terapagosstellar: { type: 'Stellar', ability: 'Teraform Zero' },
}
const ICE_FACE = 248
const NO_ABILITY = 'No Ability'
const statIds = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const
const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1)
const id = (name: string) => toID(name) as never

type Gen = ReturnType<typeof Generations.get>
const cache = new Map<number, Gen>()
const generation = (n: number): Gen => {
  let gen = cache.get(n)
  if (!gen) cache.set(n, (gen = Generations.get(n as never)))
  return gen
}

const abilityName = ({ kit, extra }: Fighter, ability: number | null) =>
  ability === null ? null : ([...kit.abilities, ...(extra?.abilities ?? [])].find((a) => a.id === ability)?.name ?? null)

/** Quem está na luta, com a forma, a habilidade e os atributos que a aba já calculou. */
function describe(f: Fighter, attacking: boolean) {
  const { kit, setup } = f
  let form = formInBattle(kit, setup, f.side)
  const ability = kit.rules.abilities ? abilityOf(setup.build, form) : null
  // O Aegislash ataca sempre na forma de lâmina.
  if (attacking && ability === STANCE_CHANGE && form.key === 'aegislash') form = kit.forms.find((x) => x.key === 'aegislashblade') ?? form
  return { form, ability, abilityName: abilityName(f, ability), raw: battleStats(kit, setup.build, form).raw }
}
type Described = ReturnType<typeof describe>

/**
 * A geração da conta. O Champions tem a dele, mas a versão 0.12.0 do pacote ainda não conhece o que o jogo ganhou
 * depois (Choice Band, Assault Vest, Latios...). A fórmula é a da Gen 9, então nesses casos a conta é feita nela, com
 * os números do Champions (conferido com a versão em desenvolvimento do pacote, ver D49).
 */
function engineFor(format: string, sides: [Fighter, Described][], moves: Move[]): number {
  const engine = engineOf(format) ?? 9
  if (engine !== 0) return engine
  const champions = generation(0)
  const known = sides.every(
    ([f, d]) =>
      champions.species.get(id(d.form.key)) &&
      (!d.abilityName || champions.abilities.get(id(d.abilityName))) &&
      (!f.setup.build.item || champions.items.get(f.setup.build.item as never)),
  )
  return known && moves.every((m) => m.class === 'status' || champions.moves.get(id(m.name))) ? 0 : 9
}

/** O que muda de um uso para o outro do mesmo golpe. */
interface Wear {
  /** Já levou um golpe: não está mais com o HP cheio (Multiscale). */
  hurt: boolean
  attackerItem: boolean
  defenderItem: boolean
  /** Estágios que o próprio golpe tirou ou deu a quem ataca. */
  boost: { stat: 'atk' | 'spa'; by: number } | null
}

function fighterPokemon(gen: Gen, f: Fighter, d: Described, over: { hurt?: boolean; noItem?: boolean; boost?: Wear['boost'] } = {}) {
  const { kit, setup: { build }, side } = f
  const { form, raw } = d
  const dynamax = side.dynamax && kit.rules.dynamax
  const species = gen.species.get(id(form.key)) ?? generation(9).species.get(id(form.key))
  const item = kit.rules.items && build.item && !over.noItem ? (gen.items.get((build.item === 'leek' && gen.num < 8 ? 'stick' : build.item) as never)?.name ?? kit.items.find((i) => i.id === build.item)?.name) : undefined
  const tera = side.tera && kit.rules.tera
  const own = tera ? teraForms[form.key] : undefined
  const ability = own?.ability ?? (d.abilityName ? (gen.abilities.get(id(d.abilityName))?.name ?? d.abilityName) : NO_ABILITY)
  const gender = form.genders.length === 1 ? form.genders[0] : form.genders.length === 0 ? null : build.gender
  const boosts = Object.fromEntries(statIds.map((s, i) => [s, i === HP ? 0 : side.boosts[i]])) as Record<(typeof statIds)[number], number>
  if (over.boost) boosts[over.boost.stat] = Math.max(-6, Math.min(6, boosts[over.boost.stat] + over.boost.by))
  const p = new Pokemon(gen, species?.name ?? form.name, {
    level: build.level,
    nature: title(build.nature ?? 'serious'),
    ability,
    abilityOn: side.abilityOn && hasSwitch(d.ability, kit.format),
    item,
    // Sem gênero escolhido, o Rivalry não muda nada.
    gender: (form.genders.length > 0 && gender ? (gender === 'male' ? 'M' : 'F') : 'N') as never,
    status: side.status ?? '',
    toxicCounter: side.status === 'tox' ? 1 : 0,
    boosts,
    teraType: tera ? ((own?.type ?? title(build.tera ?? form.types[0])) as never) : undefined,
    isDynamaxed: dynamax || undefined,
    dynamaxLevel: build.dynamaxLevel ?? 10,
    alliesFainted: side.fainted,
    boostedStat: d.ability !== null && PARADOX.has(d.ability) ? 'auto' : undefined,
    overrides: {
      types: form.types.map(title) as never,
      baseStats: Object.fromEntries(statIds.map((s, i) => [s, form.stats[i]])) as never,
      ...(gen.species.get(id(form.key)) ? {} : { name: species?.name as never, weightkg: species?.weightkg ?? 0 }),
    },
  })
  const hp = Math.max(1, Math.min(raw[HP], Math.round(raw[HP] * side.hp)))
  return withStats(p, raw, over.hurt && hp === raw[HP] ? Math.max(1, hp - 1) : hp)
}

/** Os atributos são os da aba (Stat Exp solto, AVs do Let's Go...), também nas cópias que o pacote faz por dentro. */
function withStats(p: Pokemon, raw: number[], hp: number): Pokemon {
  statIds.forEach((s, i) => (p.rawStats[s] = p.stats[s] = raw[i]))
  p.originalCurHP = hp
  const clone = p.clone.bind(p)
  p.clone = () => withStats(clone(), raw, p.originalCurHP)
  return p
}

function fieldOf(field: Conditions, attacker: SideConditions, defender: SideConditions) {
  const side = (s: SideConditions) => ({
    isReflect: s.reflect, isLightScreen: s.lightScreen, isAuroraVeil: s.auroraVeil, isTailwind: s.tailwind, isHelpingHand: s.helpingHand && field.doubles,
  })
  return new Field({
    gameType: field.doubles ? 'Doubles' : 'Singles',
    weather: field.weather ?? undefined,
    terrain: field.terrain ?? undefined,
    attackerSide: side(attacker),
    defenderSide: side(defender),
  })
}

type Data = NonNullable<ReturnType<Gen['moves']['get']>>

/** O golpe para o pacote: os números que a aba mostra valem mais (Let's Go e Champions mudaram alguns). */
function moveFor(gen: Gen, kit: Kit, move: Move, data: Data, f: Fighter, d: Described, options: { crit: boolean; hits?: number; over?: object; max: boolean }) {
  const { build } = f.setup
  let name: string = data.name
  let over: object = {}
  if (move.id === HIDDEN_POWER) {
    const type = hiddenPowerType(kit.rules.stats, build.ivs)
    name = `Hidden Power ${title(type)}`
    const ivs = Object.fromEntries(statIds.map((s, i) => [s, kit.rules.stats === 'classic' ? build.ivs[i] * 2 : build.ivs[i]]))
    over = { basePower: Stats.getHiddenPower(gen, ivs as never).power }
  } else {
    const inGen = gen.moves.get(id(move.name))
    if (!inGen || (move.power && move.power > 1 && data.basePower > 1 && move.power !== data.basePower))
      over = { ...(inGen ? {} : data), ...(move.power && move.power > 1 ? { basePower: move.power } : {}), type: title(move.type), category: title(move.class) }
  }
  const species = gen.species.get(id(d.form.key))
  return new CalcMove(gen, name, {
    ability: d.abilityName ?? undefined,
    item: build.item ? gen.items.get(build.item as never)?.name : undefined,
    isCrit: options.crit,
    isStellarFirstUse: true,
    hits: options.hits,
    useMax: options.max || undefined,
    overrides: { ...over, ...options.over },
    ...(options.max && build.gigantamax && species?.canGigantamax ? { overrideMove: species.canGigantamax } : {}),
  } as never)
}

const asRolls = (damage: Result['damage']): Rolls[] => {
  if (typeof damage === 'number') return [[damage]]
  if (Array.isArray(damage[0])) return damage as number[][]
  // Dano fixo em dois acertos (Parental Bond) vem como [40, 40].
  return damage.length < 16 ? (damage as number[]).map((d) => [d]) : [damage as number[]]
}

const nothing = (move: Move, reason: Reason | null, blockedBy: string | null = null): MoveResult => ({
  move, name: move.name, type: move.type, damage: null, reason, blockedBy, hitOptions: null, hits: 1, notes: [],
})

/** Acertos que dá para escolher: [2, 5] nos golpes de 2 a 5, [1, 10] no Population Bomb. */
function hitsOf(data: Data, attacker: Pokemon): { options: number[] | null; usual: number } {
  const { multihit } = data
  if (!multihit) return { options: null, usual: 1 }
  const [min, max] = Array.isArray(multihit) ? multihit : data.multiaccuracy ? [1, multihit] : [multihit, multihit]
  if (min === max) return { options: null, usual: max }
  if (min > 1 && attacker.hasAbility('Skill Link')) return { options: null, usual: max }
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  return { options, usual: min === 1 ? max : attacker.hasItem('Loaded Dice') ? 4 : 3 }
}

function moveResult(attacker: Fighter, defender: Fighter, a: Described, d: Described, gen: Gen, field: Conditions, move: Move): MoveResult {
  const { kit } = attacker
  if (move.class === 'status') return nothing(move, 'status')
  if (reactive.has(move.id)) return nothing(move, 'reactive')
  const max = attacker.side.dynamax && kit.rules.dynamax
  const lookup = (g: Gen) => g.moves.get(id(move.id === HIDDEN_POWER ? `Hidden Power ${hiddenPowerType(kit.rules.stats, attacker.setup.build.ivs)}` : move.name))
  const data = lookup(gen) ?? (kit.format === 'champions' ? lookup(generation(9)) : undefined)
  if (!data) return nothing(move, 'unknown')
  // No Champions o Toxic Boost tem outra força, que a conta pela Gen 9 não reproduz.
  if (kit.format === 'champions' && gen.num !== 0 && a.ability === TOXIC_BOOST && ['psn', 'tox'].includes(attacker.side.status ?? '') && move.class === 'physical')
    return nothing(move, 'unknown')
  if (!max) {
    if (ohko.has(move.id)) return nothing(move, 'ohko')
    if (random.has(move.id)) return nothing(move, 'random')
    if (move.id === BEAT_UP) return nothing(move, 'party')
    if ((halfHp.has(move.id) || move.id === ENDEAVOR) && (defender.side.dynamax || attacker.side.dynamax)) return nothing(move, 'dynamax')
  } else if (!data.maxMove?.basePower) return nothing(move, 'unknown')

  const fixedShare = !max && (halfHp.has(move.id) || move.id === ENDEAVOR)
  const { options, usual } = max ? { options: null, usual: 1 } : hitsOf(data, fighterPokemon(gen, attacker, a))
  const chosen = options?.includes(field.hits[move.id]) ? field.hits[move.id] : usual

  const run = (wear: Wear, over?: object, hits = chosen) => {
    const from = fighterPokemon(gen, attacker, a, { noItem: !wear.attackerItem, boost: wear.boost })
    const to = fighterPokemon(gen, defender, d, { hurt: wear.hurt, noItem: !wear.defenderItem })
    return calculate(gen, from, to, moveFor(gen, kit, move, data, attacker, a, { crit: field.crit, hits, over, max }), fieldOf(field, attacker.side, defender.side))
  }
  const use = (wear: Wear): { result: Result; rolls: Rolls[] } => {
    if (move.id === TRIPLE_KICK && !max) {
      // Cada acerto é mais forte que o anterior: um por vez, com a força certa.
      const each = Array.from({ length: chosen }, (_, i) => run(i === 0 ? wear : { ...wear, hurt: true }, { name: 'Triple Kick (hit)', basePower: 10 * (i + 1), multihit: undefined }, 1))
      return { result: each[0], rolls: each.flatMap((r) => asRolls(r.damage)) }
    }
    if (fixedShare) {
      // O pacote não faz estes (ou só o Nature's Madness): a força 1 só diz se o tipo ou a habilidade o barra.
      const result = run(wear, { name: `${move.name} (share)`, basePower: 1 })
      const hits = result.range()[1] > 0 || (gen.num === 1 && move.id !== ENDEAVOR)
      const hp = result.defender.curHP()
      const amount = move.id === ENDEAVOR ? Math.max(0, hp - result.attacker.curHP()) : Math.max(1, Math.floor(hp / 2))
      return { result, rolls: hits ? [[amount]] : [[0]] }
    }
    const result = run(wear)
    return { result, rolls: asRolls(result.damage) }
  }

  const start: Wear = { hurt: false, attackerItem: true, defenderItem: true, boost: null }
  const first = use(start)
  const { result } = first
  const min = first.rolls.reduce((sum, r) => sum + r[0], 0)
  const top = first.rolls.reduce((sum, r) => sum + r[r.length - 1], 0)
  const out: MoveResult = {
    ...nothing(move, null),
    name: max ? result.move.name : move.name,
    type: toID(result.move.type) || move.type,
    hitOptions: options,
    hits: first.rolls.length,
  }
  if (top === 0) return { ...out, blockedBy: result.rawDesc.defenderAbility ?? result.rawDesc.defenderItem ?? null }
  if (!max && baseOnly.has(move.id)) out.notes.push('baseOnly')
  if (friendship.has(move.id) && !max) out.notes.push('friendship')
  if (attacker.setup.build.item && / Z$/.test(result.attacker.item ?? '')) out.notes.push('zMove')

  const to = result.defender
  const absorbed = !result.attacker.hasAbility('Mold Breaker', 'Teravolt', 'Turboblaze') && ((d.ability === DISGUISE && d.form.key === 'mimikyu') || (d.ability === ICE_FACE && d.form.key === 'eiscue' && result.move.category === 'Physical'))
  if (absorbed) out.notes.push('absorbed')
  const full = to.curHP() === to.maxHP()
  // Com o HP cheio, o primeiro acerto não derruba sozinho.
  const saved = full && first.rolls[0][first.rolls[0].length - 1] >= to.curHP() ? (to.hasItem('Focus Sash') ? 'sash' : to.hasAbility('Sturdy') && gen.num !== 3 && gen.num !== 4 ? 'sturdy' : null) : null
  if (saved) out.notes.push(saved)
  const single = once.has(move.id) && !max
  if (single) out.notes.push('once')

  let ko: KnockOut | null = null
  if (!absorbed && !(byTargetHp.has(move.id) && !max && top < to.curHP())) {
    const uses: Rolls[][] = [first.rolls]
    let wear = start
    let last = first
    ko = knockOuts({
      result,
      generation: engineOf(kit.format) || 10,
      rolls: (k) => {
        while (uses.length < k) {
          const next = worn(wear, last.result, move, gen, kit, max)
          if (JSON.stringify(next) !== JSON.stringify(wear)) last = use(next)
          wear = next
          uses.push(last.rolls)
        }
        return uses[k - 1]
      },
      endures: saved !== null,
      maxUses: single ? 1 : 9,
      itemGone: worn(start, result, move, gen, kit, max).defenderItem === false,
    })
  }
  return { ...out, damage: { min, max: top, rolls: first.rolls, ko } }
}

/** Como a luta fica depois de um uso: berry e joia gastas, item derrubado, ataque que cai com o próprio golpe. */
function worn(wear: Wear, result: Result, move: Move, gen: Gen, kit: Kit, max: boolean): Wear {
  const { attacker, defender, rawDesc } = result
  const berry = !!rawDesc.defenderItem?.endsWith(' Berry')
  // Item preso (pedra de Mega, prato...) não sai: desde a Gen 6, é quando o bônus do Knock Off não vem.
  const knocked = move.id === KNOCK_OFF && !max && !!defender.item && !defender.hasAbility('Sticky Hold') && ((gen.num !== 0 && gen.num < 6) || (rawDesc.moveBP ?? 0) > result.move.bp)
  const stat = result.move.category === 'Special' ? 'spa' : 'atk'
  let by = 0
  if (result.move.dropsStats && !attacker.hasItem('White Herb')) by = kit.format === 'champions' && move.id === MAKE_IT_RAIN ? -2 : -result.move.dropsStats
  else if (selfBoost[move.id] === stat && !max && !attacker.hasAbility('Sheer Force')) by = 1
  if (attacker.hasAbility('Contrary')) by = -by
  if (attacker.hasAbility('Simple')) by *= 2
  const boost = by === 0 ? wear.boost : { stat, by: Math.max(-12, Math.min(12, (wear.boost?.by ?? 0) + by)) } as const
  return {
    hurt: true,
    attackerItem: wear.attackerItem && !rawDesc.attackerItem?.endsWith(' Gem'),
    defenderItem: wear.defenderItem && !berry && !knocked,
    boost,
  }
}

/** O que cada golpe de <attacker> faz em <defender>. O formato precisa ter conta (engineOf). */
export function duel(attacker: Fighter, defender: Fighter, moves: Move[], field: Conditions): Duel {
  const a = describe(attacker, true)
  const d = describe(defender, false)
  const gen = generation(engineFor(attacker.kit.format, [[attacker, a], [defender, d]], moves))
  const target = fighterPokemon(gen, defender, d)
  return {
    results: moves.map((m) => moveResult(attacker, defender, a, d, gen, field, m)),
    hp: { current: target.curHP(), max: target.maxHP() },
  }
}

/** A Velocidade dos dois com item, habilidade, clima, Tailwind, paralisia e estágios. */
export function speeds(one: Fighter, other: Fighter, field: Conditions): [number, number] {
  const a = describe(one, true)
  const d = describe(other, false)
  const gen = generation(engineFor(one.kit.format, [[one, a], [other, d]], []))
  // No Dynamax o Choice Scarf não vale.
  const build = (f: Fighter, x: Described) => fighterPokemon(gen, f, x, { noItem: f.side.dynamax && f.kit.rules.dynamax && f.setup.build.item === 'choicescarf' })
  const { attacker, defender } = calculate(gen, build(one, a), build(other, d), new CalcMove(gen, 'Tackle'), fieldOf(field, one.side, other.side))
  return [attacker.stats.spe, defender.stats.spe]
}
