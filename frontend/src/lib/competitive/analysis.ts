// "Este Pokémon funciona?": efeitos diretos nos atributos, fraquezas, cobertura dos golpes e o que vale conferir.
// A cobertura segue a análise de times do VGC (TeamAnalysis): o melhor golpe de ataque contra cada tipo.

import { ATK, DEF, HP, SPA, SPD, SPE, calcStats, hiddenPowerType, natureEffect, pointsLeft } from './stats'
import type { Build, Catalog, Form, Kit, Move, Setup } from './types'

const HIDDEN_POWER = 237
const TERA_BLAST = 851
const FREEZE_DRY = 573
const FLYING_PRESS = 560
const THOUSAND_ARROWS = 614
const RAYQUAZA = 384
const DRAGON_ASCENT = 620

/** Dano fixo ou nocaute direto: o tipo só diz quem é imune. */
const fixedDamage = new Set([12, 32, 49, 68, 69, 82, 90, 101, 117, 149, 162, 243, 283, 329, 368, 515, 698, 717, 877, 894])

export const formById = (kit: Kit, formId: number): Form => {
  const own = kit.forms.filter((f) => f.from.length === 0)
  return own.find((f) => f.formId === formId) ?? own[0]
}

/** As formas em que ele vira na batalha com o que está montado (Mega com a pedra, Aegislash em ataque...). */
export function battleForms(kit: Kit, setup: Setup): Form[] {
  const base = formById(kit, setup.formId)
  return kit.forms.filter((f) => {
    if (!f.from.includes(base.formId)) return false
    if (kit.rules.items && f.items.length > 0 && !f.items.includes(setup.build.item ?? '')) return false
    // O Rayquaza é o único que faz a Mega por um golpe, sem pedra.
    return !(f.mega && kit.speciesId === RAYQUAZA && !setup.build.moves.includes(DRAGON_ASCENT))
  })
}

export function moveById(kit: Kit, id: number, extra?: Catalog | null): Move | undefined {
  return kit.moves.find((m) => m.id === id) ?? extra?.moves.find((m) => m.id === id)
}

export const chosenMoves = (kit: Kit, build: Build, extra?: Catalog | null): Move[] =>
  build.moves.flatMap((id) => (id ? (moveById(kit, id, extra) ?? []) : []))

// ---- Atributos na batalha ----

/** Um efeito direto num atributo, com quem o causa (item ou habilidade). */
export interface StatEffect {
  stat: number
  factor: number
  source: 'item' | 'ability'
}

const half = [ATK, DEF, SPA, SPD, SPE] // só para os itens de treino abaixo
const speedDown = ['ironball', 'machobrace', 'powerweight', 'powerbracer', 'powerbelt', 'powerlens', 'powerband', 'poweranklet']

/** O que o item muda nos atributos, sem condição de batalha. */
export function itemEffects(kit: Kit, item: string | null): StatEffect[] {
  const e = (factor: number, ...stats: number[]): StatEffect[] => stats.map((stat) => ({ stat, factor, source: 'item' }))
  const s = kit.speciesId
  const gen = kit.generation
  switch (item) {
    case 'choiceband':
      return e(1.5, ATK)
    case 'choicespecs':
      return e(1.5, SPA)
    case 'choicescarf':
      return e(1.5, SPE)
    case 'assaultvest':
      return e(1.5, SPD)
    case 'eviolite':
      return kit.canEvolve ? e(1.5, DEF, SPD) : []
    case 'lightball':
      return s === 25 ? (gen >= 4 ? e(2, ATK, SPA) : e(2, SPA)) : []
    case 'thickclub':
      return s === 104 || s === 105 ? e(2, ATK) : []
    case 'deepseatooth':
      return s === 366 ? e(2, SPA) : []
    case 'deepseascale':
      return s === 366 ? e(2, SPD) : []
    case 'souldew':
      return (s === 380 || s === 381) && gen < 7 ? e(1.5, SPA, SPD) : []
    case 'quickpowder':
      return s === 132 ? e(2, SPE) : []
    case 'metalpowder':
      return s === 132 ? (gen === 2 ? e(1.5, DEF, SPD) : e(2, DEF)) : []
    default:
      return item && speedDown.includes(item) ? e(0.5, SPE) : []
  }
}

const abilityStat: Record<number, [number, number]> = {
  37: [ATK, 2], // Huge Power
  74: [ATK, 2], // Pure Power
  55: [ATK, 1.5], // Hustle
  169: [DEF, 2], // Fur Coat
  255: [ATK, 1.5], // Gorilla Tactics
}

export interface BattleStats {
  /** Os da tela do jogo: base, nível, pontos, IVs e natureza. */
  raw: number[]
  /** Com o efeito direto do item e da habilidade. */
  final: number[]
  effects: StatEffect[]
}

/** Os atributos com que a montagem entra na batalha (na forma vista). É o que uma calculadora de dano usaria. */
export function battleStats(kit: Kit, build: Build, form: Form): BattleStats {
  const raw = calcStats(kit.rules.stats, form.stats, build)
  const ability = abilityOf(build, form)
  const effects = [
    ...(kit.rules.items ? itemEffects(kit, build.item) : []),
    ...(ability !== null && abilityStat[ability]
      ? [{ stat: abilityStat[ability][0], factor: abilityStat[ability][1], source: 'ability' as const }]
      : []),
  ].filter((e) => half.includes(e.stat))
  const final = raw.map((v, i) => effects.filter((e) => e.stat === i).reduce((acc, e) => Math.floor(acc * e.factor), v))
  return { raw, final, effects }
}

/** HP com Dynamax ativo: de 1,5 a 2 vezes, pelo nível Dynamax. */
export const dynamaxHp = (hp: number, level: number) => (hp === 1 ? 1 : Math.floor(hp * (1.5 + 0.05 * level)))

/** A habilidade que vale na forma: a Mega (e as outras formas de batalha) troca pela dela. */
export const abilityOf = (build: Build, form: Form): number | null => (form.from.length > 0 ? (form.abilities[0]?.id ?? null) : build.ability)

// ---- Defesa ----

/** Tipos com que ele se defende: os da Tera (menos a Stellar, que não muda) ou os da forma. */
export const defenseTypes = (form: Form, build: Build, tera: boolean) =>
  tera && build.tera && build.tera !== 'stellar' ? [build.tera] : form.types

/** Habilidades que mudam o dano recebido de um tipo: [tipo, fator, geração em que passou a valer]. */
const abilityDefense: Record<number, [string, number, number?][]> = {
  10: [['electric', 0]], // Volt Absorb
  11: [['water', 0]], // Water Absorb
  18: [['fire', 0]], // Flash Fire
  26: [['ground', 0]], // Levitate
  31: [['electric', 0, 5]], // Lightning Rod
  47: [['fire', 0.5], ['ice', 0.5]], // Thick Fat
  78: [['electric', 0]], // Motor Drive
  85: [['fire', 0.5]], // Heatproof
  87: [['water', 0], ['fire', 1.25]], // Dry Skin
  114: [['water', 0, 5]], // Storm Drain
  157: [['grass', 0]], // Sap Sipper
  199: [['fire', 0.5]], // Water Bubble
  218: [['fire', 2]], // Fluffy
  272: [['ghost', 0.5]], // Purifying Salt
  273: [['fire', 0]], // Well-Baked Body
  297: [['ground', 0]], // Earth Eater
}
const WONDER_GUARD = 25

export interface DefenseEntry {
  type: string
  factor: number
  /** A habilidade ou o Air Balloon mudou o que os tipos dariam. */
  changed: boolean
}

/** Quanto leva de cada tipo de ataque. */
export function defenseChart(kit: Kit, build: Build, form: Form, tera = false): DefenseEntry[] {
  const own = defenseTypes(form, build, tera)
  const ability = kit.rules.abilities ? abilityOf(build, form) : null
  return kit.types.map((type) => {
    const byType = own.reduce((acc, def) => acc * (kit.typeChart[type]?.[def] ?? 1), 1)
    let factor = byType
    for (const [t, f, since] of abilityDefense[ability ?? 0] ?? []) if (t === type && kit.generation >= (since ?? 0)) factor *= f
    if (ability === WONDER_GUARD && byType <= 1) factor = 0
    if (kit.rules.items && build.item === 'airballoon' && type === 'ground') factor = 0
    return { type, factor, changed: factor !== byType }
  })
}

// ---- Ataque ----

/** O tipo com que o golpe sai (Hidden Power pelos IVs, Tera Blast pela Tera). */
export function moveType(kit: Kit, build: Build, move: Move, tera = false): string {
  if (move.id === HIDDEN_POWER) return hiddenPowerType(kit.rules.stats, build.ivs)
  if (move.id === TERA_BLAST && tera && build.tera) return build.tera
  return move.type
}

function attackFactor(kit: Kit, type: string, move: Move, defense: string): number {
  // Stellar só bate mais forte em quem terastalizou.
  let factor = type === 'stellar' ? 1 : (kit.typeChart[type]?.[defense] ?? 1)
  if (move.id === FREEZE_DRY && defense === 'water') factor = 2
  if (move.id === FLYING_PRESS) factor *= kit.typeChart.flying?.[defense] ?? 1
  if (move.id === THOUSAND_ARROWS && defense === 'flying') factor = 1
  return fixedDamage.has(move.id) ? Math.min(1, factor) : factor
}

export interface CoverageEntry {
  type: string
  best: number
  /** Golpes que batem forte nele. */
  by: string[]
}

export const damagingMoves = (kit: Kit, build: Build, extra?: Catalog | null) => chosenMoves(kit, build, extra).filter((m) => m.class !== 'status')

/** O melhor que os golpes de ataque fazem contra cada tipo (Pokémon de um tipo só). Sem golpe de ataque, vazio. */
export function coverage(kit: Kit, build: Build, tera = false, extra?: Catalog | null): CoverageEntry[] {
  const moves = damagingMoves(kit, build, extra)
  if (moves.length === 0) return []
  return kit.types.map((type) => {
    const factors = moves.map((m) => ({ name: m.name, factor: attackFactor(kit, moveType(kit, build, m, tera), m, type) }))
    return { type, best: Math.max(...factors.map((f) => f.factor)), by: factors.filter((f) => f.factor > 1).map((f) => f.name) }
  })
}

// ---- O que vale conferir ----

export interface Note {
  /** "warn" = combinação que não existe de verdade ou sem efeito; "tip" = dá para melhorar. */
  tone: 'warn' | 'tip'
  key: string
  params?: Record<string, string | number>
}

const choiceItems = ['choiceband', 'choicespecs', 'choicescarf']
/** Usam outro atributo para bater: Foul Play (o do alvo) e Body Press (a própria Defesa). */
const otherAttackStat = new Set([492, 776])

export function reviewNotes(kit: Kit, setup: Setup, extra?: Catalog | null): Note[] {
  const { build } = setup
  const { rules } = kit
  const form = formById(kit, setup.formId)
  const notes: Note[] = []
  const warn = (key: string, params?: Note['params']) => notes.push({ tone: 'warn', key, params })
  const tip = (key: string, params?: Note['params']) => notes.push({ tone: 'tip', key, params })
  const moves = chosenMoves(kit, build, extra)
  const attacks = moves.filter((m) => m.class !== 'status')
  const older = moves.filter((m) => form.olderMoves.includes(m.id))
  const item = rules.items && build.item ? build.item : null

  // Combinações incomuns (só entram por texto importado ou montagem antiga).
  for (const m of moves) if (!form.moves.includes(m.id) && !form.olderMoves.includes(m.id)) warn('moveNotLearned', { move: m.name })
  if (new Set(moves.map((m) => m.id)).size < moves.length) warn('repeatedMove')
  if (rules.abilities && build.ability !== null && !form.abilities.some((a) => a.id === build.ability)) warn('abilityNotOwn')
  if (item && !kit.items.some((i) => i.id === item)) warn('itemNotInFormat')
  const left = pointsLeft(rules, build.points)
  if (left !== null && left < 0) warn('tooManyPoints', { n: -left })
  if (build.points.some((p) => p > rules.pointsPerStat)) warn('tooManyInStat', { n: rules.pointsPerStat })
  if (form.items.length > 0 && rules.items && !form.items.includes(item ?? '')) warn('formNeedsItem', { form: form.name })
  if (rules.genders && build.gender && form.genders.length > 0 && !form.genders.includes(build.gender)) warn('genderNotOwn')

  // Escolhas que se atrapalham.
  if (item === 'assaultvest' && moves.some((m) => m.class === 'status')) tip('assaultVestStatus')
  if (item && choiceItems.includes(item) && moves.some((m) => m.class === 'status')) tip('choiceStatus')
  if (item === 'choiceband' && !attacks.some((m) => m.class === 'physical')) tip('choiceBandUnused')
  if (item === 'choicespecs' && !attacks.some((m) => m.class === 'special')) tip('choiceSpecsUnused')
  if (item === 'eviolite' && !kit.canEvolve) tip('evioliteUseless')
  const nature = rules.natures ? natureEffect(build.nature) : null
  if (nature && attacks.length > 0) {
    const uses = (cls: string) => attacks.some((m) => m.class === cls && !otherAttackStat.has(m.id))
    if ((nature.down === ATK && uses('physical')) || (nature.down === SPA && uses('special'))) tip('natureLowersAttack', { stat: nature.down })
    if ((nature.up === ATK && !uses('physical')) || (nature.up === SPA && !uses('special'))) tip('natureRaisesUnused', { stat: nature.up })
  }
  if (moves.length > 0 && attacks.length === 0) tip('noAttack')
  else if (attacks.length > 0 && !attacks.some((m) => form.types.includes(moveType(kit, build, m)))) tip('noStab')
  if (older.length > 0) tip('olderMoves', { moves: older.map((m) => m.name).join(', ') })
  if (left !== null && left > (rules.stats === 'modern' ? 3 : 0)) tip('pointsLeft', { n: left })
  return notes
}

/** HP e os dois lados da defesa num número só (HP × Defesa), para comparar quem aguenta mais. */
export const bulk = (stats: number[]) => ({ physical: stats[HP] * stats[DEF], special: stats[HP] * stats[SPD] })
