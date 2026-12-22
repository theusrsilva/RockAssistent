// O que a seção Evolução mostra: contas puras sobre as etapas da ficha (D44).

import type { EvolutionStep } from '../../lib/dex'
import { GAME_VERSIONS } from '../../lib/gameVersions'

export interface EvolutionView {
  /** Etapas visíveis por distância até a primeira visível. */
  stages: EvolutionStep[][]
  /** Evoluções só de outros jogos (ou travadas neste), com quem evolui. */
  others: { step: EvolutionStep; from: EvolutionStep }[]
  /** Sobrou alguma evolução para mostrar neste jogo (feita ou travada). */
  hasEvolution: boolean
}

/** Visível: o que existe no jogo e sempre a espécie da ficha. */
export function evolutionView(chain: EvolutionStep[], current: number): EvolutionView {
  const visible = chain.filter((s) => s.status !== 'elsewhere' || s.speciesId === current)
  const parentOf = (s: EvolutionStep, list: EvolutionStep[]) => list.find((p) => p.speciesId === s.fromSpeciesId)
  const depth = (s: EvolutionStep): number => {
    const parent = parentOf(s, visible)
    return parent ? depth(parent) + 1 : 0
  }
  const stages: EvolutionStep[][] = []
  for (const step of visible) (stages[depth(step)] ??= []).push(step)
  const others = chain.flatMap((step) => {
    const from = parentOf(step, chain)
    return from && step.others.length > 0 ? [{ step, from }] : []
  })
  return { stages, others, hasEvolution: stages.length > 1 }
}

/** Nomes dos jogos, na ordem de lançamento. */
export function gameNames(keys: string[]): string {
  return keys.map((k) => GAME_VERSIONS.find((g) => g.key === k)?.name.replace(' / ', '/') ?? k).join(', ')
}
