// A conta dos atributos em cada geração, conferida com o PKHeX (stat-vectors.json) e, no Champions, com os números da
// tela do Showdown.

import type { Build, Rules, StatSystem } from './types'

/** Ordem dos atributos em todo o módulo. */
export const STATS = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const
export const HP = 0
export const ATK = 1
export const DEF = 2
export const SPA = 3
export const SPD = 4
export const SPE = 5

/** Na ordem dos ids do jogo: a linha é o atributo que sobe, a coluna o que desce (Ataque, Defesa, Velocidade, Esp., Def. Esp.). */
export const NATURES = [
  'hardy', 'lonely', 'brave', 'adamant', 'naughty',
  'bold', 'docile', 'relaxed', 'impish', 'lax',
  'timid', 'hasty', 'serious', 'jolly', 'naive',
  'modest', 'mild', 'quiet', 'bashful', 'rash',
  'calm', 'gentle', 'sassy', 'careful', 'quirky',
]
const natureOrder = [ATK, DEF, SPE, SPA, SPD]

/** O que a natureza sobe e desce; null nas neutras. */
export function natureEffect(nature: string | null): { up: number; down: number } | null {
  const id = NATURES.indexOf(nature ?? '')
  if (id < 0) return null
  const up = natureOrder[Math.floor(id / 5)]
  const down = natureOrder[id % 5]
  return up === down ? null : { up, down }
}

const effortMultiplier = [0, 2, 3, 4, 7, 8, 9, 14, 15, 16, 25]

/** Os seis atributos finais. <base>, <points> e <ivs> na ordem de STATS. */
export function calcStats(
  system: StatSystem,
  base: number[],
  { level, points, ivs, nature }: Pick<Build, 'level' | 'points' | 'ivs' | 'nature'>,
): number[] {
  const effect = system === 'classic' ? null : natureEffect(nature)
  const amplify = (i: number, v: number) =>
    i === effect?.up ? Math.floor((v * 110) / 100) : i === effect?.down ? Math.floor((v * 90) / 100) : v

  return base.map((b, i) => {
    const p = points[i] ?? 0
    const iv = ivs[i] ?? 0
    switch (system) {
      case 'classic': {
        // Stat Exp: a raiz arredondada para cima (até 255) dividida por 4.
        const exp = Math.floor(Math.min(255, Math.ceil(Math.sqrt(p))) / 4)
        const value = Math.floor(((2 * (b + iv) + exp) * level) / 100)
        return value + (i === HP ? level + 10 : 5)
      }
      case 'champions':
        // Nível 50 fixo e sem IVs: base + pontos + 75 no HP e + 20 nos outros.
        return b === 1 && i === HP ? 1 : i === HP ? b + p + 75 : amplify(i, b + p + 20)
      case 'awakening': {
        const value = Math.floor(((2 * b + iv) * level) / 100)
        // Com a amizade no máximo, 10% a mais (menos no HP). Os AVs somam direto.
        return i === HP ? value + level + 10 + p : Math.floor((amplify(i, value + 5) * 110) / 100) + p
      }
      case 'effort': {
        const f = Math.fround
        const bonus = Math.round(f(f(f(Math.sqrt(b) * effortMultiplier[Math.min(10, p)]) + level) / f(2.5)))
        const value =
          i === HP ? Math.floor(f(f(f(f(level / 100) + 1) * b) + level)) : amplify(i, Math.floor(f(f(f(f(level / 50) + 1) * b) / f(1.5))))
        return value + bonus
      }
      default: {
        if (b === 1 && i === HP) return 1 // Shedinja
        const value = Math.floor(((2 * b + iv + Math.floor(p / 4) + (i === HP ? 100 : 0)) * level) / 100)
        return i === HP ? value + 10 : amplify(i, value + 5)
      }
    }
  })
}

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** Quanto ainda dá para gastar; null = sem limite de soma. */
export const pointsLeft = (rules: Rules, points: number[]) => (rules.pointsTotal === null ? null : rules.pointsTotal - sum(points))

/** Muda os pontos de um atributo sem passar do limite dele nem do total. */
export function setPoint(rules: Rules, points: number[], stat: number, value: number): number[] {
  const next = [...points]
  const left = rules.pointsTotal === null ? Infinity : rules.pointsTotal - (sum(points) - points[stat])
  next[stat] = Math.max(0, Math.min(rules.pointsPerStat, Math.max(0, left), Math.floor(value) || 0))
  if (rules.stats === 'classic' && (stat === SPA || stat === SPD)) next[SPA] = next[SPD] = next[stat] // Especial é um só
  return next
}

/** Gens 1 e 2: o DV de HP vem dos outros, e os dois Especiais são um só. */
export function classicDvs(dvs: number[], changed: number = SPA): number[] {
  const next = [...dvs]
  next[SPA] = next[SPD] = next[changed === SPD ? SPD : SPA]
  next[HP] = ((next[ATK] & 1) << 3) | ((next[DEF] & 1) << 2) | ((next[SPE] & 1) << 1) | (next[SPA] & 1)
  return next
}

export function setIv(rules: Rules, ivs: number[], stat: number, value: number): number[] {
  const next = [...ivs]
  next[stat] = Math.max(0, Math.min(rules.ivMax, Math.floor(value) || 0))
  return rules.stats === 'classic' ? classicDvs(next, stat) : next
}

/** Gen 2: o shiny sai dos DVs. */
export const isShinyByDvs = (dvs: number[]) => dvs[DEF] === 10 && dvs[SPE] === 10 && dvs[SPA] === 10 && (dvs[ATK] & 2) === 2

export const shinyDvs = (on: boolean) => classicDvs(on ? [0, 15, 10, 10, 10, 10] : [15, 15, 15, 15, 15, 15])

const hiddenPowerTypes = [
  'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel',
  'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark',
]

/** Tipo do Hidden Power pelos DVs (Gen 2) ou IVs. */
export function hiddenPowerType(system: StatSystem, ivs: number[]): string {
  if (system === 'classic') return hiddenPowerTypes[(ivs[ATK] % 4) * 4 + (ivs[DEF] % 4)]
  const bits = [HP, ATK, DEF, SPE, SPA, SPD].reduce((acc, stat, i) => acc + ((ivs[stat] & 1) << i), 0)
  return hiddenPowerTypes[Math.floor((bits * 15) / 63)]
}
