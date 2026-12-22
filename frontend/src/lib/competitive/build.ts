// Montar, trocar de formato e guardar o rascunho.

import { formById } from './analysis'
import { classicDvs } from './stats'
import type { Build, Kit, Rules, Setup } from './types'

const six = (v: number) => [v, v, v, v, v, v]

/** Pontos e IVs de partida: nas Gens 1 e 2, tudo no máximo (não há limite de soma); nas outras, sem pontos. */
export const startPoints = (rules: Rules) => six(rules.stats === 'classic' ? rules.pointsPerStat : 0)
export const startIvs = (rules: Rules) => (rules.stats === 'classic' ? classicDvs(six(rules.ivMax)) : six(rules.ivMax))

export function newSetup(kit: Kit, formId = 0): Setup {
  const form = formById(kit, formId)
  const { rules } = kit
  return {
    format: kit.format,
    formId: form.formId,
    build: {
      nickname: null,
      level: rules.fixedLevel ?? 50,
      shiny: false,
      gender: null,
      item: rules.items ? (form.items[0] ?? null) : null,
      ability: rules.abilities && form.abilities.length === 1 ? form.abilities[0].id : null,
      moves: [0, 0, 0, 0],
      points: startPoints(rules),
      ivs: startIvs(rules),
      nature: rules.natures ? 'serious' : null,
      tera: rules.tera ? form.types[0] : null,
      dynamaxLevel: rules.dynamax ? 10 : null,
      gigantamax: false,
    },
  }
}

/** O que saiu ao trocar de formato ou de forma, para a tela avisar. */
export type Dropped = 'form' | 'item' | 'ability' | 'moves' | 'points' | 'level'

/**
 * Leva a montagem para outro formato: fica o que existe lá; sai o resto. Pontos e IVs só passam entre formatos da mesma
 * conta (EVs não são Stat Exp nem pontos do Champions).
 */
export function convertSetup(setup: Setup, from: Rules, kit: Kit): { setup: Setup; dropped: Dropped[] } {
  const { rules } = kit
  const fresh = newSetup(kit, setup.formId)
  const form = formById(kit, setup.formId)
  const old = setup.build
  const dropped: Dropped[] = []
  if (form.formId !== setup.formId) dropped.push('form')

  const item = old.item && rules.items && kit.items.some((i) => i.id === old.item) ? old.item : null
  if (old.item && !item) dropped.push('item')
  const ability = form.abilities.some((a) => a.id === old.ability) ? old.ability : null
  if (old.ability !== null && ability === null && rules.abilities) dropped.push('ability')
  const moves = old.moves.map((id) => (form.moves.includes(id) || form.olderMoves.includes(id) ? id : 0))
  if (moves.some((id, i) => id !== old.moves[i])) dropped.push('moves')
  const sameMath = from.stats === rules.stats && from.ivMax === rules.ivMax
  if (!sameMath && old.points.some((p, i) => p !== startPoints(from)[i])) dropped.push('points')
  if (rules.fixedLevel && old.level !== rules.fixedLevel) dropped.push('level')

  return {
    setup: {
      format: kit.format,
      formId: form.formId,
      build: {
        ...fresh.build,
        nickname: old.nickname,
        level: rules.fixedLevel ?? old.level,
        shiny: old.shiny && rules.shiny && rules.stats !== 'classic',
        gender: old.gender && rules.genders && form.genders.includes(old.gender) ? old.gender : null,
        item: item ?? fresh.build.item,
        ability: ability ?? fresh.build.ability,
        moves,
        points: sameMath ? old.points : fresh.build.points,
        ivs: sameMath ? old.ivs : fresh.build.ivs,
        nature: rules.natures ? (old.nature ?? 'serious') : null,
        tera: rules.tera ? (old.tera ?? fresh.build.tera) : null,
        dynamaxLevel: rules.dynamax ? (old.dynamaxLevel ?? 10) : null,
        gigantamax: rules.dynamax && form.gigantamax && old.gigantamax,
      },
    },
    dropped,
  }
}

/** Muda o item: se ele pede uma forma (prato do Arceus, máscara do Ogerpon...), ela vai junto; sem ele, volta. */
export function withItem(kit: Kit, setup: Setup, item: string | null): Setup {
  const own = kit.forms.filter((f) => f.from.length === 0)
  const current = formById(kit, setup.formId)
  const wanted = item ? own.find((f) => f.items.includes(item)) : undefined
  const form = wanted ?? (current.items.length > 0 ? own[0] : current)
  return withForm(kit, { ...setup, build: { ...setup.build, item } }, form.formId, false)
}

/** Muda a forma: sai o que ela não tem (habilidade, golpes); com <fixItem>, entra o item que ela exige. */
export function withForm(kit: Kit, setup: Setup, formId: number, fixItem = true): Setup {
  const form = formById(kit, formId)
  if (form.formId === setup.formId) return setup
  const { build } = setup
  const before = formById(kit, setup.formId)
  let item = build.item
  if (fixItem && kit.rules.items) {
    if (form.items.length > 0) item = form.items.includes(item ?? '') ? item : form.items[0]
    else if (item && before.items.includes(item)) item = null
  }
  const own = (id: number) => form.moves.includes(id) || form.olderMoves.includes(id)
  const known = (id: number) => before.moves.includes(id) || before.olderMoves.includes(id)
  return {
    ...setup,
    formId: form.formId,
    build: {
      ...build,
      item,
      ability: form.abilities.some((a) => a.id === build.ability) ? build.ability : form.abilities.length === 1 ? form.abilities[0].id : null,
      // Golpe que já era incomum (importado) fica: a tela segue avisando.
      moves: build.moves.map((id) => (id && known(id) && !own(id) ? 0 : id)),
      gender: build.gender && form.genders.length > 0 && !form.genders.includes(build.gender) ? null : build.gender,
      gigantamax: build.gigantamax && form.gigantamax,
    },
  }
}

export const sameSetup = (a: Setup, b: Setup) =>
  a.format === b.format && a.formId === b.formId && buildKey(a.build) === buildKey(b.build)

const buildKey = (b: Build) =>
  JSON.stringify([
    b.nickname || null, b.level, b.shiny, b.gender, b.item, b.ability, b.moves, b.points, b.ivs, b.nature, b.tera,
    b.dynamaxLevel, b.gigantamax,
  ])

// ---- Rascunho ----

/** O que estava na mesa num Pokémon: sobrevive a trocar de aba, sair da ficha e recarregar. */
export interface Draft extends Setup {
  savedId: string | null
}

const draftKey = (account: string | null, species: number) => `traderock.competitive.${account ?? 'local'}.${species}`

type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const browserStore = (): DraftStore | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadDraft(account: string | null, species: number, store = browserStore()): Draft | null {
  try {
    const draft = JSON.parse(store?.getItem(draftKey(account, species)) ?? 'null') as Draft | null
    const b = draft?.build
    return b && typeof draft.format === 'string' && [b.points, b.ivs].every((v) => v?.length === 6) && b.moves?.length === 4 ? draft : null
  } catch {
    return null
  }
}

export function saveDraft(account: string | null, species: number, draft: Draft | null, store = browserStore()) {
  try {
    if (draft) store?.setItem(draftKey(account, species), JSON.stringify(draft))
    else store?.removeItem(draftKey(account, species))
  } catch {
    // sem armazenamento: vale enquanto a página estiver aberta
  }
}
