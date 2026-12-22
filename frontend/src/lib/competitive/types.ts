// Aba Competitivo da Pokédex: tipos espelho dos DTOs de /api/dex/competitive (TradeRock.Core/Competitive).

export type StatSystem = 'classic' | 'modern' | 'awakening' | 'effort' | 'champions'

export interface Rules {
  stats: StatSystem
  fixedLevel: number | null
  pointsPerStat: number
  /** null = sem limite de soma. */
  pointsTotal: number | null
  /** 0 = o formato não tem IVs. */
  ivMax: number
  natures: boolean
  abilities: boolean
  items: boolean
  shiny: boolean
  genders: boolean
  tera: boolean
  dynamax: boolean
  pp: boolean
}

export interface Format {
  key: string
  generation: number
  available: boolean
}

export interface Form {
  /** 0 = a forma padrão; senão, o pokemon do PokeAPI (sprites, "?forma="). */
  formId: number
  /** Id do Showdown (abomasnowmega). */
  key: string
  name: string
  types: string[]
  /** HP, Ataque, Defesa, Ataque Especial, Defesa Especial, Velocidade. */
  stats: number[]
  abilities: { id: number; hidden: boolean }[]
  genders: ('male' | 'female')[]
  moves: number[]
  /** Só vindo transferido de um jogo mais antigo. */
  olderMoves: number[]
  /** Itens que a forma exige; basta um. */
  items: string[]
  mega: boolean
  /** Formas de onde ela sai na batalha; vazio = dá para montar direto. */
  from: number[]
  gigantamax: boolean
}

export interface Move {
  id: number
  name: string
  type: string
  class: string
  power: number | null
  /** null = não erra. */
  accuracy: number | null
  pp: number | null
  priority: number
  effect: string
}

export interface Named<T> {
  id: T
  name: string
  effect: string
}

export interface Catalog {
  moves: Move[]
  abilities: Named<number>[]
}

export interface Kit {
  format: string
  generation: number
  speciesId: number
  speciesName: string
  canEvolve: boolean
  rules: Rules
  forms: Form[]
  moves: Move[]
  items: Named<string>[]
  abilities: Named<number>[]
  types: string[]
  typeChart: Record<string, Record<string, number>>
}

/** As escolhas de uma montagem (o BuildSpec do servidor). Golpe 0 = vaga vazia. */
export interface Build {
  nickname: string | null
  level: number
  shiny: boolean
  gender: 'male' | 'female' | null
  item: string | null
  ability: number | null
  moves: number[]
  /** EVs, Stat Exp, AVs, níveis de esforço ou pontos do Champions. */
  points: number[]
  ivs: number[]
  nature: string | null
  tera: string | null
  dynamaxLevel: number | null
  gigantamax: boolean
}

/** O que está na mesa: formato, forma e escolhas. */
export interface Setup {
  format: string
  formId: number
  build: Build
}

/** Uma forma que se monta direto num formato (a busca do adversário). */
export interface SpeciesRow {
  speciesId: number
  formId: number
  /** Id do Showdown. */
  key: string
  name: string
}

export interface SavedBuild extends Setup {
  id: string
  speciesId: number
  name: string
  createdAt: string
  updatedAt: string
}
