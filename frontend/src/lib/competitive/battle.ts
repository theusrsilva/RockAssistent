// O estado da calculadora de dano: adversário, condições da luta, o que cada formato tem e o que fica guardado.
// A conta em si está em damage.ts, que só é baixado quando a calculadora abre.

import { battleForms, formById } from './analysis'
import { readDraft } from './build'
import { ATK, DEF, HP, SPA, SPD, SPE } from './stats'
import type { Form, Kit, Move, Setup } from './types'

export type Status = 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz'
export type Weather = 'Sun' | 'Rain' | 'Sand' | 'Hail' | 'Snow' | 'Harsh Sunshine' | 'Heavy Rain' | 'Strong Winds'
export type Terrain = 'Electric' | 'Grassy' | 'Misty' | 'Psychic'

export interface SideConditions {
  /** Estágios de −6 a +6, na ordem de STATS (o do HP não é usado). */
  boosts: number[]
  status: Status | null
  /** Quanto resta do HP: 1 = cheio. */
  hp: number
  /** A forma em que está na batalha (Mega...); null = a da montagem. */
  form: number | null
  tera: boolean
  dynamax: boolean
  /** Flash Fire já ativado, Intimidate na entrada... */
  abilityOn: boolean
  /** Aliados que já caíram (Supreme Overlord). */
  fainted: number
  reflect: boolean
  lightScreen: boolean
  auroraVeil: boolean
  helpingHand: boolean
  tailwind: boolean
}

export interface Conditions {
  weather: Weather | null
  terrain: Terrain | null
  doubles: boolean
  crit: boolean
  /** Acertos escolhidos nos golpes múltiplos, pelo id do golpe. */
  hits: Record<string, number>
}

export const freshSide = (): SideConditions => ({
  boosts: [0, 0, 0, 0, 0, 0], status: null, hp: 1, form: null, tera: false, dynamax: false, abilityOn: false, fainted: 0,
  reflect: false, lightScreen: false, auroraVeil: false, helpingHand: false, tailwind: false,
})
export const freshConditions = (): Conditions => ({ weather: null, terrain: null, doubles: false, crit: false, hits: {} })

// ---- O que cada formato tem ----

/** Geração da conta em cada formato (0 = Champions). Fora daqui, a tela diz que não calcula. */
const engines: Record<string, number> = {
  champions: 0, rb: 1, y: 1, gs: 2, c: 2, rs: 3, e: 3, frlg: 3, dp: 4, pt: 4, hgss: 4, bw: 5, b2w2: 5, xy: 6, oras: 6, sm: 7, usum: 7,
  lgpe: 7, swsh: 8, bdsp: 8, sv: 9,
}

/** null = não há conta confiável: o Legends: Arceus e o Legends: Z-A têm batalhas com regras próprias. */
export const engineOf = (format: string): number | null => engines[format] ?? null

export interface BattleOptions {
  weathers: Weather[]
  terrains: Terrain[]
  doubles: boolean
  auroraVeil: boolean
  tailwind: boolean
  /** Um atributo Especial só. */
  special: boolean
  statuses: Status[]
}

export function battleOptions(format: string): BattleOptions {
  const engine = engineOf(format) ?? 9
  const letsGo = format === 'lgpe'
  const gen = engine === 0 ? 9 : engine
  const primal: Weather[] = ['oras', 'sm', 'usum'].includes(format) ? ['Harsh Sunshine', 'Heavy Rain', 'Strong Winds'] : []
  return {
    weathers: gen < 2 || letsGo ? [] : ['Sun', 'Rain', 'Sand', ...(gen < 3 ? [] : [gen === 9 ? ('Snow' as const) : ('Hail' as const)]), ...primal],
    terrains: gen < 6 || letsGo ? [] : gen === 6 ? ['Electric', 'Grassy', 'Misty'] : ['Electric', 'Grassy', 'Misty', 'Psychic'],
    doubles: gen >= 3,
    auroraVeil: gen >= 7 && !letsGo,
    tailwind: gen >= 4 && !letsGo,
    special: gen === 1,
    statuses: ['brn', 'par', 'psn', 'tox', 'slp', 'frz'],
  }
}

/** Habilidades que só valem depois de algo acontecer: a tela pergunta. */
const switchable = new Set([
  18, // Flash Fire
  22, // Intimidate
  57, 58, // Plus e Minus
  84, // Unburden
  112, // Slow Start
  198, // Stakeout
  280, // Electromorphosis
])
const onceInGen9 = new Set([234, 235]) // Intrepid Sword e Dauntless Shield: no Sword/Shield, em toda entrada
export const hasSwitch = (ability: number | null, format: string) =>
  ability !== null && (switchable.has(ability) || (format === 'sv' && onceInGen9.has(ability)))
export const SUPREME_OVERLORD = 293

/** A forma com que ele está na batalha. A Tera do Terapagos já traz a forma dela. */
export function formInBattle(kit: Kit, setup: Setup, side: Pick<SideConditions, 'form' | 'tera'>): Form {
  const forms = battleForms(kit, setup)
  const stellar = side.tera ? forms.find((f) => f.key === 'terapagosstellar') : undefined
  return stellar ?? forms.find((f) => f.formId === side.form) ?? formById(kit, setup.formId)
}

/** O tipo Tera que vale: o do Ogerpon vem da máscara, e o do Terapagos é sempre Stellar. */
export function teraType(kit: Kit, setup: Setup): string {
  const form = formById(kit, setup.formId)
  if (kit.speciesId === 1024) return 'stellar'
  if (kit.speciesId === 1017) return form.types[1] ?? form.types[0]
  return setup.build.tera ?? form.types[0]
}

// ---- Pontos de partida do adversário ----

export const PRESETS = ['none', 'physicalWall', 'specialWall', 'attacker'] as const
export type Preset = (typeof PRESETS)[number]

/** O lado mais forte dele no ataque. */
const attacksWith = (form: Form) => (form.stats[SPA] > form.stats[ATK] ? SPA : ATK)

/** Distribui os pontos de um jeito comum; itens, golpes e o resto ficam como estão. */
export function applyPreset(kit: Kit, setup: Setup, preset: Preset): Setup {
  const { rules } = kit
  const attack = attacksWith(formById(kit, setup.formId))
  const special = attack === SPA
  const wanted: Record<Preset, { stats: number[]; nature: string }> = {
    none: { stats: [], nature: 'serious' },
    physicalWall: { stats: [HP, DEF, SPD], nature: special ? 'bold' : 'impish' },
    specialWall: { stats: [HP, SPD, DEF], nature: special ? 'calm' : 'careful' },
    attacker: { stats: [attack, SPE, HP], nature: special ? 'modest' : 'adamant' },
  }
  const { stats, nature } = wanted[preset]
  const points = [0, 0, 0, 0, 0, 0]
  let left = rules.pointsTotal ?? Infinity
  for (const stat of stats) {
    // 510 EVs: os 6 do fim só dão um ponto com 4.
    const value = Math.min(rules.pointsPerStat, left, rules.stats === 'modern' && left < 252 ? 4 : Infinity)
    points[stat] = value
    left -= value
  }
  if (rules.stats === 'classic') points[SPA] = points[SPD] = Math.max(points[SPA], points[SPD])
  return { ...setup, build: { ...setup.build, points, nature: rules.natures ? nature : null } }
}

/** Qual ponto de partida está valendo, se for um deles. */
export const presetOf = (kit: Kit, setup: Setup): Preset | null =>
  PRESETS.find((p) => {
    const { build } = applyPreset(kit, setup, p)
    return build.nature === setup.build.nature && build.points.join() === setup.build.points.join()
  }) ?? null

/** Sem habilidade escolhida, a primeira dele: Levitate ou Thick Fat mudam demais a conta para ficar de fora. */
export const withAbility = (kit: Kit, setup: Setup): Setup =>
  !kit.rules.abilities || setup.build.ability !== null
    ? setup
    : { ...setup, build: { ...setup.build, ability: formById(kit, setup.formId).abilities[0]?.id ?? null } }

/** Gastam um turno, falham fácil ou derrubam quem usa: não entram na sugestão. */
const unreliable = /cannot move next|turn 1|first turn|turns after|faints|fails|cannot be selected|user loses|sp\. atk by 2|user's attack|sleeping target/i

/** Quatro golpes de ataque prováveis para quem ainda não tem nenhum: os mais fortes, um por tipo, primeiro os do tipo dele. */
export function suggestMoves(kit: Kit, setup: Setup): number[] {
  const form = formById(kit, setup.formId)
  const cls = attacksWith(form) === SPA ? 'special' : 'physical'
  const gap = Math.abs(form.stats[ATK] - form.stats[SPA])
  const score = (m: Move) =>
    (m.power ?? 0) * ((m.accuracy ?? 100) / 100) * (form.types.includes(m.type) ? 1.5 : 1) * (m.class === cls ? 1 : gap > 20 ? 0.5 : 0.95)
  const known = new Set(form.moves)
  const ranked = kit.moves
    .filter((m) => known.has(m.id) && m.class !== 'status' && (m.power ?? 0) >= 40 && !unreliable.test(m.effect))
    .sort((a, b) => score(b) - score(a) || a.id - b.id)
  const best = ranked.filter((m, i) => ranked.findIndex((x) => x.type === m.type) === i)
  const picked = [...best.filter((m) => form.types.includes(m.type)), ...best.filter((m) => !form.types.includes(m.type))].slice(0, 4)
  return [0, 1, 2, 3].map((i) => picked[i]?.id ?? 0)
}

// ---- O que fica guardado ----

export interface Foe extends Setup {
  speciesId: number
  /** Nome da montagem salva de onde ele veio. */
  name: string | null
}

/** Uma preferência da conta só: o último adversário e as condições (dex.calc). */
export interface Battle {
  foe: Foe | null
  foeSide: SideConditions
  /** As minhas condições valem só para o Pokémon em que foram escolhidas. */
  mine: { speciesId: number; side: SideConditions }
  field: Conditions
}

export const freshBattle = (speciesId: number): Battle => ({
  foe: null, foeSide: freshSide(), mine: { speciesId, side: freshSide() }, field: freshConditions(),
})

const statuses: unknown[] = ['brn', 'par', 'psn', 'tox', 'slp', 'frz']
const weathers: unknown[] = ['Sun', 'Rain', 'Sand', 'Hail', 'Snow', 'Harsh Sunshine', 'Heavy Rain', 'Strong Winds']
const terrains: unknown[] = ['Electric', 'Grassy', 'Misty', 'Psychic']
const between = (v: unknown, min: number, max: number, other: number) => (typeof v === 'number' && v >= min && v <= max ? v : other)

function readSide(value: unknown): SideConditions {
  const s = (value ?? {}) as Partial<SideConditions>
  return {
    boosts: [0, 1, 2, 3, 4, 5].map((i) => Math.trunc(between(s.boosts?.[i], -6, 6, 0))),
    status: statuses.includes(s.status) ? (s.status as Status) : null,
    hp: between(s.hp, 0.0001, 1, 1),
    form: typeof s.form === 'number' ? s.form : null,
    fainted: Math.trunc(between(s.fainted, 0, 5, 0)),
    tera: s.tera === true, dynamax: s.dynamax === true, abilityOn: s.abilityOn === true, reflect: s.reflect === true,
    lightScreen: s.lightScreen === true, auroraVeil: s.auroraVeil === true, helpingHand: s.helpingHand === true, tailwind: s.tailwind === true,
  }
}

/** O que estava guardado, sem confiar no formato: campo estragado volta ao normal. */
export function readBattle(value: unknown, speciesId: number): Battle {
  const v = (value ?? {}) as Partial<Battle>
  const foe = readDraft(v.foe) as (Foe & { savedId?: unknown }) | null
  const field = (v.field ?? {}) as Partial<Conditions>
  return {
    foe: foe && Number.isInteger(foe.speciesId) && foe.speciesId > 0
      ? { speciesId: foe.speciesId, name: typeof foe.name === 'string' ? foe.name : null, format: foe.format, formId: foe.formId, build: foe.build }
      : null,
    foeSide: readSide(v.foeSide),
    mine: { speciesId, side: v.mine?.speciesId === speciesId ? readSide(v.mine.side) : freshSide() },
    field: {
      weather: weathers.includes(field.weather) ? (field.weather as Weather) : null,
      terrain: terrains.includes(field.terrain) ? (field.terrain as Terrain) : null,
      doubles: field.doubles === true,
      crit: field.crit === true,
      hits: Object.fromEntries(Object.entries(field.hits ?? {}).filter(([k, n]) => /^\d+$/.test(k) && Number.isInteger(n) && n >= 1 && n <= 10).slice(0, 40)),
    },
  }
}

/** Só o que existe no formato: a chuva guardada não vale na primeira geração. */
export function conditionsIn(format: string, field: Conditions): Conditions {
  const o = battleOptions(format)
  const snow = o.weathers.includes('Snow')
  const cold = field.weather === 'Hail' || field.weather === 'Snow' ? (snow ? 'Snow' : 'Hail') : field.weather
  return {
    ...field,
    weather: cold && o.weathers.includes(cold) ? cold : null,
    terrain: field.terrain && o.terrains.includes(field.terrain) ? field.terrain : null,
    doubles: field.doubles && o.doubles,
  }
}

export function sideIn(kit: Kit, side: SideConditions, doubles: boolean): SideConditions {
  const o = battleOptions(kit.format)
  const boosts = o.special ? side.boosts.map((b, i) => (i === SPD ? side.boosts[SPA] : b)) : side.boosts
  return {
    ...side,
    boosts,
    tera: side.tera && kit.rules.tera,
    dynamax: side.dynamax && kit.rules.dynamax,
    auroraVeil: side.auroraVeil && o.auroraVeil,
    tailwind: side.tailwind && o.tailwind,
    helpingHand: side.helpingHand && doubles,
  }
}

// ---- Resultado em palavras ----

/** O nocaute em poucas palavras: em quantos usos ele começa a ser possível e em quantos é certo. */
export function koSummary(chances: number[]): { uses: number; chance: number; sure: number | null } | null {
  const first = chances.findIndex((c) => c > 0)
  if (first < 0) return null
  const sure = chances.findIndex((c) => c >= 0.99999)
  return { uses: first + 1, chance: chances[first], sure: sure < 0 ? null : sure + 1 }
}

/** Uma casa, para baixo, como a calculadora do Showdown: 99,96% não vira 100%. */
export const damagePercent = (damage: number, max: number) => Math.floor((damage * 1000) / max) / 10

/** Chance que não é 0 nem 1 nunca aparece como 0% ou 100%. */
export const chancePercent = (chance: number) => (chance >= 0.99999 ? 100 : chance <= 0 ? 0 : Math.max(0.1, Math.min(99.9, Math.round(chance * 1000) / 10)))
