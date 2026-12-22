// Nuzlocke: tipos espelho de /api/nuzlocke (TradeRock.Core/Nuzlocke) e contas puras da tela da run.

import { useAppliedChanges } from '../../lib/synced'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TFunction } from 'i18next'
import { api, ApiError, spriteUrl } from '../../lib/api'
import type { EvolutionWay } from '../../lib/evolution'

export interface NuzlockeRules {
  firstEncounterOnly: boolean
  nicknameRequired: boolean
  faintIsDeath: boolean
  speciesClause: boolean
  shinyClause: boolean
  dupesClause: boolean
  levelCapRequired: boolean
  custom: string | null
}

/** As regras de liga/desliga, na ordem em que aparecem. */
export const RULE_KEYS = [
  'firstEncounterOnly',
  'nicknameRequired',
  'faintIsDeath',
  'speciesClause',
  'shinyClause',
  'dupesClause',
  'levelCapRequired',
] as const satisfies readonly (keyof NuzlockeRules)[]

export type RuleKey = (typeof RULE_KEYS)[number]

export const DEFAULT_RULES: NuzlockeRules = {
  firstEncounterOnly: true,
  nicknameRequired: true,
  faintIsDeath: true,
  speciesClause: false,
  shinyClause: false,
  dupesClause: false,
  levelCapRequired: false,
  custom: null,
}

export type RunStatus = 'active' | 'paused' | 'champion' | 'wipe'
export type MonStatus = 'party' | 'box' | 'dead' | 'missed' | 'failed'

export interface RunInfo {
  id: string
  name: string
  gameKey: string
  version: string | null
  /** Inicial escolhido pelo jogador (identificador do PokeAPI); null = não informado. */
  starter: string | null
  rules: NuzlockeRules
  status: RunStatus
  startedAt: string
  endedAt: string | null
  currentAreaId: string | null
}

export interface MonInfo {
  id: string
  areaId: string
  species: number
  form: number
  nickname: string | null
  level: number
  status: MonStatus
  deathCause: string | null
  caughtAt: string
  diedAt: string | null
  /** Identificadores do PokeAPI ("thunder-shock"). */
  moves: string[]
  shiny: boolean
  /** Inicial que a run pôs sozinha: só usa a área quando ela é uma cidade. */
  isStarter?: boolean
  /** Id do pokemon do PokeAPI da forma (regionais...), para o sprite; null na padrão. */
  formId?: number | null
}

/** Sprite de quem tem espécie, forma (formId) e talvez shiny. */
export const formSprite = (m: { species: number; formId?: number | null; shiny?: boolean }) =>
  spriteUrl(m.species, { shiny: m.shiny, form: m.formId ?? undefined })

export interface GameArea {
  id: string
  name: string
  kind: string
  order: number
  mapNode: string | null
  pokeApiLocationId: number | null
  bossesBefore: string[]
}

export interface BossPokemon {
  species: number
  form: number
  level: number
  moves: string[]
  ability: string | null
  item: string | null
  teraType: string | null
}

export interface BossBattle {
  id: string
  kind: string
  name: string
  title: string | null
  location: string | null
  order: number
  badge: string | null
  party: BossPokemon[]
  levelCap: number
  verified: boolean
  notes: string | null
  versions: string[] | null
  /**
   * Times que dependem do inicial do jogador (rivais e afins); `party`/`levelCap` são o time padrão. No `nextBoss` da
   * run já vem o time do inicial da run (e sem variantes, se o backend achou a dele).
   */
  variants?: BossVariant[] | null
  /** Luta que não dá o level cap (revanche, pós-jogo, luta extra): fica fechada na etapa da área. */
  optional?: boolean
  /** Sprite do treinador (id de trainer-sprites.json); null nas lutas contra Pokémon e em quem não tem sprite (D43). */
  sprite?: string | null
  /** Se a luta dá o level cap (ginásios, trials, rivais, Elite 4, campeão, chefe da equipe do mal). */
  cap?: boolean
}

/** Time de um chefe para quem escolheu o inicial `starter` (identificador do PokeAPI do inicial do jogador). */
export interface BossVariant {
  starter: string
  party: BossPokemon[]
  levelCap: number
  verified: boolean
}

/** Um inicial que o jogador escolhe (GET /api/data/{jogo}/starters). */
export interface StarterInfo {
  id: string
  species: number
}

/**
 * A variante mostrada de um chefe: a do inicial pedido; sem pedido (ou sem variante dele), a primeira. Null quando a
 * batalha tem um time só.
 */
export function chosenVariant(boss: BossBattle, starter: string | null): BossVariant | null {
  const variants = boss.variants ?? []
  return variants.find((v) => v.starter === starter) ?? variants[0] ?? null
}

/** Time, cap e conferência mostrados para o chefe com o inicial pedido (o padrão quando não tem variantes). */
export function bossTeam(boss: BossBattle, starter: string | null): Pick<BossVariant, 'party' | 'levelCap' | 'verified'> {
  return chosenVariant(boss, starter) ?? boss
}

export interface TrainerBattle {
  id: string
  area: string
  class: string
  name: string
  party: BossPokemon[]
  verified: boolean
  versions: string[] | null
  /** Sprite da classe (ou do personagem); null quando não há (D43). */
  sprite?: string | null
}

export interface SpeciesEncounterOption {
  species: number
  form: number
  name: string
  methods: string[]
  minLevel: number
  maxLevel: number
  versions: string[]
  formId?: number | null
}

export interface RunView {
  run: RunInfo
  currentArea: GameArea | null
  nextBoss: BossBattle | null
  levelCap: number | null
  areaEncounters: SpeciesEncounterOption[]
  areaTrainers: TrainerBattle[]
  trainersAvailable: boolean
  party: MonInfo[]
  box: MonInfo[]
  graveyard: MonInfo[]
  overCap: MonInfo[]
  lost: MonInfo[]
  defeatedBosses: string[]
  visitedAreas: string[]
  /** A run etapa a etapa: áreas e lutas que dão o cap, na ordem do jogo. */
  steps: RunStep[]
  /** Id da etapa aberta (`area:<id>` ou `boss:<id>`). */
  currentStep: string | null
  /** A luta da etapa aberta (time do inicial da run), quando ela é uma luta. */
  stepBoss: BossBattle | null
  /** Lutas opcionais da etapa da área atual. */
  optionalBosses: BossBattle[]
}

/** Uma etapa da run (área para decidir o encontro, ou luta que dá o cap). */
export interface RunStep {
  id: string
  kind: 'area' | 'boss'
  refId: string
  name: string
  location: string | null
  levelCap: number | null
  done: boolean
  /** Lutas: sprite do treinador e o primeiro Pokémon do time (mostrado quando não há sprite). */
  sprite?: string | null
  species?: number | null
}

/** Tipos e status base de uma espécie e forma no jogo (GET /api/dex/battle-info). */
export interface BattleMon {
  species: number
  form: number
  types: string[]
  stats: { hp: number; attack: number; defense: number; specialAttack: number; specialDefense: number; speed: number; total: number }
}

export interface MoveBattleInfo {
  id: number
  identifier: string
  name: string
  type: string
  class: string | null
  power: number | null
}

export interface BattleInfo {
  pokemon: BattleMon[]
  moves: MoveBattleInfo[]
}

export interface RunSummary {
  id: string
  name: string
  gameKey: string
  version: string | null
  status: RunStatus
  startedAt: string
  endedAt: string | null
  currentAreaId: string | null
  partyCount: number
  deadCount: number
  bossesDefeated: number
}

export interface LearnsetMove {
  move: string
  name: string
  type: string
  level: number
}

export interface EvolutionLearnset {
  species: number
  /** Forma do destino (posição no PokeAPI, 0 = padrão) e o id dela para o sprite. */
  form?: number
  formId?: number | null
  name: string
  ways: EvolutionWay[]
  onEvolve: LearnsetMove[]
  upcoming: LearnsetMove[]
}

export interface MonLearnset {
  species: number
  level: number
  known: LearnsetMove[]
  upcoming: LearnsetMove[]
  evolutions: EvolutionLearnset[]
}

// ---- Contas puras ----

/** Quem da equipe passou do level cap (sem cap, ninguém). */
export function overCap(party: MonInfo[], cap: number | null): MonInfo[] {
  if (!cap || cap <= 0) return []
  return party.filter((m) => m.level > cap)
}

/** Regras ligadas, na ordem fixa. */
export const activeRules = (rules: NuzlockeRules): RuleKey[] => RULE_KEYS.filter((k) => rules[k])

/** Nome curto de uma regra. */
export const formatRule = (t: TFunction, key: RuleKey): string => t(`nuzlocke.rules.${key}.name`)

/** Lista de textos das regras da run (as ligadas e o texto livre). */
export function formatRules(t: TFunction, rules: NuzlockeRules): string[] {
  const list = activeRules(rules).map((k) => formatRule(t, k))
  const custom = rules.custom?.trim()
  if (custom) list.push(custom)
  return list.length ? list : [t('nuzlocke.rules.none')]
}

/**
 * Área já usada: tem algum registro que não seja "pulado" (missed). O inicial automático só conta numa cidade (dado numa
 * rota, o primeiro selvagem ainda vale). Igual ao backend.
 */
export function areaUsed(view: RunView, area: Pick<GameArea, 'id' | 'kind'>): boolean {
  return [...view.party, ...view.box, ...view.graveyard, ...view.lost].some(
    (m) => m.areaId === area.id && m.status !== 'missed' && !(m.isStarter && area.kind !== 'city'),
  )
}

export const sortAreas = (areas: GameArea[]): GameArea[] => [...areas].sort((a, b) => a.order - b.order)

/** Golpes prováveis quando a run não gravou nenhum: os 4 últimos aprendidos por nível (sem repetir). */
export function defaultMoves(known: LearnsetMove[]): string[] {
  // Cada golpe conta pelo maior nível em que é aprendido; os 4 de nível mais alto ficam.
  const level = new Map<string, number>()
  for (const m of known) level.set(m.move, Math.max(level.get(m.move) ?? -1, m.level))
  return [...level.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([move]) => move)
    .slice(-4)
}

export interface RunStats {
  caught: number
  deaths: number
  bosses: number
  areas: number
  shinies: number
  lost: number
}

export function runStats(view: RunView): RunStats {
  const caught = [...view.party, ...view.box, ...view.graveyard]
  return {
    caught: caught.length,
    deaths: view.graveyard.length,
    bosses: view.defeatedBosses.length,
    areas: view.visitedAreas.length,
    shinies: caught.filter((m) => m.shiny).length,
    lost: view.lost.length,
  }
}

export const isFinished = (status: RunStatus) => status === 'champion' || status === 'wipe'

// ---- Erros ----

/** Erros com texto próprio (o resto vira "common.error"). */
export const NUZLOCKE_ERRORS = [
  'unknown_game',
  'unknown_version',
  'invalid_starter',
  'version_required',
  'unknown_area',
  'unknown_boss',
  'unknown_step',
  'invalid_name',
  'invalid_status',
  'invalid_species',
  'invalid_form',
  'invalid_level',
  'nickname_required',
  'nickname_too_long',
  'death_cause_too_long',
  'custom_too_long',
  'invalid_move',
  'too_many_moves',
  'area_already_used',
  'dupe',
  'party_full',
  'run_not_found',
  'mon_not_found',
  'run_finished',
] as const

export function nuzlockeErrorMessage(t: TFunction, e: unknown): string {
  const code = e instanceof ApiError ? e.code : null
  return code && (NUZLOCKE_ERRORS as readonly string[]).includes(code) ? t(`nuzlocke.errors.${code}`) : t('common.error')
}

// ---- Carregamento ----

/**
 * A run aberta: carrega e aplica o RunView devolvido pelas alterações (<mutate>). Cada pedido leva um número de
 * sequência e só o mais novo vale: uma resposta atrasada não apaga um estado mais novo. Trocar de run limpa a tela.
 */
export function useRun(id: string) {
  const [state, setState] = useState<{ id: string; view: RunView | null; error: unknown }>({ id, view: null, error: null })
  if (state.id !== id) setState({ id, view: null, error: null })
  const last = useRef(0)
  const applied = useAppliedChanges()

  useEffect(() => {
    const seq = ++last.current
    api.get<RunView>(`/api/nuzlocke/${id}`).then(
      (view) => seq === last.current && setState({ id, view, error: null }),
      (error: unknown) => seq === last.current && setState({ id, view: null, error }),
    )
  }, [id, applied])

  const mutate = useCallback(
    async (request: Promise<RunView>) => {
      const seq = ++last.current
      const view = await request
      if (seq === last.current) setState((s) => (s.id === view.run.id ? { ...s, view, error: null } : s))
      return view
    },
    [],
  )

  return { view: state.id === id ? state.view : null, error: state.id === id ? state.error : null, mutate }
}

export interface EvolveOption {
  species: number
  form: number
  formId: number | null
  name: string
  /** Jeitos que servem no nível atual (qualquer um); nos que não são só por nível o app não sabe se a condição foi cumprida. */
  ways: EvolutionWay[]
  /** Algum jeito já dá: chegou no nível dele, ou ele não pede nível. */
  ready: boolean
}

/** Só pede o nível, sem outra condição: o botão sai em destaque e sem explicação. */
export const onlyLevel = (way: EvolutionWay): boolean =>
  way.method === 'level' && way.level != null && Object.entries(way).every(([k, v]) => k === 'method' || k === 'level' || v == null || v === false)

/** Evoluções possíveis de quem está no nível dado, uma por espécie e forma. */
export function evolveOptions(evolutions: EvolutionLearnset[], level: number): EvolveOption[] {
  return evolutions.map((ev) => {
    const now = ev.ways.filter((w) => w.level == null || w.level <= level)
    return {
      species: ev.species,
      form: ev.form ?? 0,
      formId: ev.formId ?? null,
      name: ev.name,
      ways: now.length > 0 ? now : ev.ways,
      ready: now.length > 0,
    }
  })
}
