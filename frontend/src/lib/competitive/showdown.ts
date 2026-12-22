// Texto do Pokémon Showdown: copiar a montagem e importar uma de fora.

import { chosenMoves, formById } from './analysis'
import { newSetup } from './build'
import { NATURES, classicDvs, isShinyByDvs } from './stats'
import type { Build, Catalog, Kit, Setup, SpeciesRow } from './types'

const statNames = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe']
const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1)

/** O id do Showdown de um nome: só letras e números, em minúsculas. */
export const slug = (name: string) => name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

const line = (values: number[], skip: number) =>
  values.flatMap((v, i) => (v === skip ? [] : [`${v} ${statNames[i]}`])).join(' / ')

export function toShowdown(kit: Kit, setup: Setup, extra?: Catalog | null): string {
  const { build } = setup
  const { rules } = kit
  const form = formById(kit, setup.formId)
  const gender = rules.genders && build.gender ? (build.gender === 'male' ? ' (M)' : ' (F)') : ''
  const item = rules.items ? kit.items.find((i) => i.id === build.item)?.name : undefined
  const ability = [...kit.abilities, ...(extra?.abilities ?? [])].find((a) => a.id === build.ability)?.name
  const nick = build.nickname?.trim()
  const lines = [`${nick && nick !== form.name ? `${nick} (${form.name})` : form.name}${gender}${item ? ` @ ${item}` : ''}`]
  if (rules.abilities && ability) lines.push(`Ability: ${ability}`)
  if (build.level !== 100) lines.push(`Level: ${build.level}`)
  if (rules.shiny && build.shiny) lines.push('Shiny: Yes')
  if (rules.dynamax && build.dynamaxLevel !== null && build.dynamaxLevel !== 10) lines.push(`Dynamax Level: ${build.dynamaxLevel}`)
  if (rules.dynamax && build.gigantamax) lines.push('Gigantamax: Yes')
  if (rules.tera && build.tera) lines.push(`Tera Type: ${title(build.tera)}`)
  // Nas Gens 1 e 2 o Showdown escreve o Stat Exp como EV (252 = o máximo, que não aparece) e o DV dobrado.
  const classic = rules.stats === 'classic'
  const points = classic ? line(build.points.map((p) => Math.min(252, Math.floor(Math.sqrt(p) / 4) * 4)), 252) : line(build.points, 0)
  if (points) lines.push(`EVs: ${points}`)
  if (rules.natures && build.nature) lines.push(`${title(build.nature)} Nature`)
  const ivs = rules.ivMax === 0 ? '' : classic ? line(build.ivs.map((v) => v * 2), 30) : line(build.ivs, 31)
  if (ivs) lines.push(`IVs: ${ivs}`)
  for (const m of chosenMoves(kit, build, extra)) lines.push(`- ${m.name}`)
  return lines.join('\n')
}

/** Uma linha do texto que não deu para usar. */
export interface Skipped {
  kind: 'item' | 'ability' | 'move' | 'line'
  text: string
}

export type ImportResult = { ok: true; setup: Setup; skipped: Skipped[] } | { ok: false; error: 'empty' | 'otherSpecies'; name?: string }

/** O primeiro Pokémon do texto, linha por linha. */
const firstBlock = (text: string) =>
  text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter((l) => !/^===.*===$/.test(l)).join('\n').trim().split(/\n\s*\n/)[0]

/** "Apelido (Espécie) (M) @ Item" em partes. */
function readHead(first: string) {
  const at = first.lastIndexOf(' @ ')
  let head = (at >= 0 ? first.slice(0, at) : first).trim()
  const itemName = at >= 0 ? first.slice(at + 3).trim() : null
  let gender: Build['gender'] = null
  const g = /\s*\((M|F|N)\)$/.exec(head)
  if (g) {
    gender = g[1] === 'M' ? 'male' : g[1] === 'F' ? 'female' : null
    head = head.slice(0, g.index)
  }
  const nick = /^(.*)\(([^()]+)\)$/.exec(head)
  return { speciesName: (nick ? nick[2] : head).trim(), nickname: nick?.[1].trim(), itemName, gender }
}

/** De quem é o texto, entre os Pokémon do formato: "Charizard-Mega-X" e "Gastrodon-East" caem na forma de base. */
export function speciesOf(text: string, list: SpeciesRow[]): { row: SpeciesRow | null; name: string } {
  const first = firstBlock(text).split('\n')[0]
  const name = first ? readHead(first).speciesName : ''
  for (let part = name; part; part = part.includes('-') ? part.slice(0, part.lastIndexOf('-')) : '') {
    const wanted = slug(part)
    const row = list.find((s) => s.key === wanted || slug(s.name) === wanted)
    if (row) return { row, name }
  }
  return { row: null, name }
}

/** Lê o primeiro Pokémon do texto para o formato da tela. Golpe ou habilidade que a espécie não teria entra (a tela avisa). */
export function fromShowdown(text: string, kit: Kit, catalog: Catalog): ImportResult {
  const [first, ...rest] = firstBlock(text).split('\n')
  if (!first) return { ok: false, error: 'empty' }

  const { speciesName, nickname, itemName, gender } = readHead(first)
  const wanted = slug(speciesName)
  let form = kit.forms.find((f) => f.key === wanted || slug(f.name) === wanted)
  // Gigantamax e Mega no nome: é o mesmo Pokémon, que muda na batalha.
  const gmax = /gmax$/.test(wanted)
  if (!form && gmax) form = kit.forms.find((f) => f.key === wanted.slice(0, -4))
  // Forma só visual (Vivillon-Fancy, Gastrodon-East): joga igual à padrão.
  if (!form && wanted.startsWith(slug(kit.speciesName))) form = kit.forms[0]
  if (!form) return { ok: false, error: 'otherSpecies', name: speciesName }
  const megaItem = form.from.length > 0 ? form.items[0] : undefined
  if (form.from.length > 0) form = formById(kit, form.from[0])

  const setup = newSetup(kit, form.formId)
  const { build } = setup
  const { rules } = kit
  const skipped: Skipped[] = []
  build.nickname = nickname ? nickname.slice(0, 24) : null
  build.level = rules.fixedLevel ?? 100
  build.gender = rules.genders ? gender : null
  build.ability = null
  build.gigantamax = gmax && form.gigantamax
  if (rules.items) {
    const item = itemName && kit.items.find((i) => i.id === slug(itemName))
    if (itemName && !item) skipped.push({ kind: 'item', text: itemName })
    build.item = item ? item.id : (megaItem ?? form.items[0] ?? null)
  }

  const classic = rules.stats === 'classic'
  const spread = (value: string, start: number, map: (n: number) => number, max: number) => {
    const out = Array<number>(6).fill(start)
    for (const part of value.split('/')) {
      const m = /^\s*(\d+)\s+(\w+)/.exec(part)
      const stat = m ? statNames.findIndex((s) => s.toLowerCase() === m[2].toLowerCase()) : -1
      if (m && stat >= 0) out[stat] = Math.max(0, Math.min(max, map(Number(m[1]))))
      else if (m && /^spc$/i.test(m[2])) out[3] = out[4] = Math.max(0, Math.min(max, map(Number(m[1]))))
    }
    return out
  }
  const moves: number[] = []
  let shiny = false
  for (const l of rest) {
    const field = /^([A-Za-z ]+):\s*(.+)$/.exec(l)
    const nature = /^([A-Za-z]+) Nature\b/.exec(l)
    if (l.startsWith('-')) {
      // "Hidden Power [Fire]" e "Hidden Power Fire" são o mesmo golpe: o tipo sai dos IVs.
      const name = l.slice(1).split('/')[0].trim()
      const id = slug(name.replace(/^(Hidden Power)\b.*$/i, '$1'))
      const move = kit.moves.find((m) => slug(m.name) === id) ?? catalog.moves.find((m) => slug(m.name) === id)
      if (!move) skipped.push({ kind: 'move', text: name })
      else if (moves.length < 4) moves.push(move.id)
    } else if (nature) {
      if (rules.natures && NATURES.includes(nature[1].toLowerCase())) build.nature = nature[1].toLowerCase()
    } else if (field) {
      const value = field[2].trim()
      switch (slug(field[1])) {
        case 'ability': {
          if (!rules.abilities) break
          const ability = [...kit.abilities, ...catalog.abilities].find((a) => slug(a.name) === slug(value))
          if (ability) build.ability = ability.id
          else skipped.push({ kind: 'ability', text: value })
          break
        }
        case 'level':
          if (!rules.fixedLevel) build.level = Math.max(1, Math.min(100, Number.parseInt(value, 10) || 100))
          break
        case 'shiny':
          shiny = /^y/i.test(value)
          break
        case 'gigantamax':
          build.gigantamax = /^y/i.test(value) && form.gigantamax
          break
        case 'dynamaxlevel':
          if (rules.dynamax) build.dynamaxLevel = Math.max(0, Math.min(10, Number.parseInt(value, 10) || 0))
          break
        case 'teratype':
          if (rules.tera && (kit.types.includes(slug(value)) || slug(value) === 'stellar')) build.tera = slug(value)
          break
        case 'evs':
        case 'avs':
        case 'gvs':
        case 'sps':
          build.points = classic
            ? spread(value, rules.pointsPerStat, (n) => (n >= 252 ? rules.pointsPerStat : n * n), rules.pointsPerStat)
            : spread(value, 0, (n) => n, 65535)
          break
        case 'ivs':
          if (rules.ivMax > 0) build.ivs = classic ? classicDvs(spread(value, 15, (n) => Math.floor(n / 2), 15)) : spread(value, 31, (n) => n, 31)
          break
        // Dizem respeito ao jogo de verdade ou a formatos que a aba não simula.
        case 'happiness':
        case 'pokeball':
        case 'hiddenpower':
          break
        default:
          skipped.push({ kind: 'line', text: l })
      }
    } else if (l) skipped.push({ kind: 'line', text: l })
  }
  build.moves = [0, 1, 2, 3].map((i) => moves[i] ?? 0)
  build.shiny = classic ? rules.shiny && isShinyByDvs(build.ivs) : shiny && rules.shiny
  return { ok: true, setup, skipped }
}
