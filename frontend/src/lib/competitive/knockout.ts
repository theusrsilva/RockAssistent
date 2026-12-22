// Chance de nocaute em 1, 2, 3... usos do mesmo golpe: soma todos os valores possíveis de cada acerto, com o que muda o
// HP no caminho (berries de cura, Focus Sash e o fim do turno). Conta só o que é certo: não entram crítico, erro nem
// efeitos secundários com chance.

import type { Result } from '@smogon/calc'

/** Os valores possíveis de um acerto, todos com a mesma chance. */
export type Rolls = number[]

export interface KnockOutInput {
  /** A conta do primeiro uso: quem apanha, o campo e o golpe. */
  result: Result
  /** 1 a 9; 10 = Champions, que usa frações próprias. */
  generation: number
  /** Os valores de cada acerto no uso k (a partir de 1). */
  rolls: (k: number) => Rolls[]
  /** Focus Sash ou Sturdy: o primeiro golpe não derruba quem está com o HP cheio. */
  endures: boolean
  maxUses: number
  /** O golpe tira o item no primeiro uso. */
  itemGone: boolean
}

interface EndOfTurn {
  /** Quanto o HP muda no fim do turno k (positivo = recupera). */
  change: (turn: number) => number
  after: string[]
}

const TRAPPING = ['Bind', 'Clamp', 'Fire Spin', 'Infestation', 'Magma Storm', 'Sand Tomb', 'Snap Trap', 'Thunder Cage', 'Whirlpool', 'Wrap', 'G-Max Sandblast', 'G-Max Centiferno'] as const
const GMAX_RESIDUE = [['G-Max Vine Lash', 'Grass'], ['G-Max Wildfire', 'Fire'], ['G-Max Cannonade', 'Water'], ['G-Max Volcalith', 'Rock']] as const

/** O fim do turno de quem apanha, com as frações de cada geração. */
function endOfTurn({ attacker, defender: d, move, field }: Result, g: number, itemGone: boolean): EndOfTurn {
  const hp = d.maxHP(true) // o Dynamax não aumenta estes valores
  const part = (n: number) => Math.max(1, Math.floor(hp / n))
  const guarded = d.hasAbility('Magic Guard')
  const covered = attacker.hasAbility('Sheer Force') || d.hasItem('Covert Cloak') || d.hasAbility('Shield Dust')
  const noHeal = move.named('Psychic Noise') && !covered && !d.hasAbility('Aroma Veil')
  const grounded = d.hasItem('Iron Ball') || !(d.hasType('Flying') || d.hasAbility('Levitate') || d.hasItem('Air Balloon'))
  const item = !itemGone && !d.hasAbility('Klutz')
  const after: string[] = []
  let total = 0
  const add = (amount: number, key: string) => {
    if (amount > 0 && noHeal) return
    total += amount
    after.push(key)
  }

  if (field.hasWeather('Sun', 'Harsh Sunshine')) {
    if (d.hasAbility('Dry Skin')) add(-part(8), 'drySkin')
    else if (d.hasAbility('Solar Power')) add(-part(8), 'solarPower')
  } else if (field.hasWeather('Rain', 'Heavy Rain')) {
    if (d.hasAbility('Dry Skin')) add(part(8), 'drySkin')
    else if (d.hasAbility('Rain Dish')) add(part(16), 'rainDish')
  } else if (field.hasWeather('Sand')) {
    if (!d.hasType('Rock', 'Ground', 'Steel') && !guarded && !d.hasAbility('Overcoat', 'Sand Force', 'Sand Rush', 'Sand Veil') && !d.hasItem('Safety Goggles'))
      add(-part(g === 2 ? 8 : 16), 'sand')
  } else if (field.hasWeather('Hail', 'Snow')) {
    if (d.hasAbility('Ice Body')) add(part(16), 'iceBody')
    else if (field.hasWeather('Hail') && !d.hasType('Ice') && !guarded && !d.hasAbility('Overcoat', 'Snow Cloak') && !d.hasItem('Safety Goggles'))
      add(-part(16), 'hail')
  }

  if (item && d.hasItem('Leftovers')) add(part(16), 'leftovers')
  else if (item && d.hasItem('Black Sludge')) {
    if (d.hasType('Poison')) add(part(16), 'blackSludge')
    else if (!guarded) add(-part(8), 'blackSludge')
  } else if (item && d.hasItem('Sticky Barb') && !guarded) add(-part(8), 'stickyBarb')

  if (field.hasTerrain('Grassy') && grounded) add(part(16), 'grassyTerrain')

  let toxic = 0
  if (d.hasStatus('psn', 'tox') && d.hasAbility('Poison Heal')) add(part(8), 'poisonHeal')
  else if (!guarded && d.hasStatus('psn')) add(-part(g === 1 ? 16 : 8), 'poison')
  else if (!guarded && d.hasStatus('tox')) {
    toxic = part(16)
    after.push('toxic')
  } else if (!guarded && d.hasStatus('brn')) add(-part((g === 1 || g > 6 ? 16 : 8) * (d.hasAbility('Heatproof') ? 2 : 1)), 'burn')
  else if (!guarded && attacker.hasAbility('Bad Dreams') && (d.hasStatus('slp') || d.hasAbility('Comatose'))) add(-part(8), 'badDreams')

  if (!guarded) {
    // O golpe que prende fica 2 turnos ou mais: conta em todos os que a tela mostra.
    if (g > 1 && move.named(...TRAPPING)) add(-part(g > 5 ? (attacker.hasItem('Binding Band') ? 6 : 8) : g === 5 && attacker.hasItem('Binding Band') ? 8 : 16), 'trap')
    if (move.named('Salt Cure') && !covered) add(-part((d.hasType('Water', 'Steel') ? 4 : 8) * (g === 10 ? 2 : 1)), 'saltCure')
    for (const [name, immune] of GMAX_RESIDUE) if (move.named(name) && !d.hasType(immune)) add(-part(6), 'gmax')
  }
  return { change: (turn) => total - toxic * turn, after }
}

/** Berries que curam sozinhas quando o HP cai: [até quanto do HP, quanto recupera]. */
function healingBerry({ attacker, defender: d }: Result, g: number, itemGone: boolean): { below: number; heal: number } | null {
  if (itemGone || !d.item || d.hasAbility('Klutz') || attacker.hasAbility('Unnerve', 'As One (Glastrier)', 'As One (Spectrier)')) return null
  const hp = d.maxHP(true)
  const ripen = d.hasAbility('Ripen') ? 2 : 1
  const at = (below: number, heal: number) => ({ below: Math.floor(d.maxHP() * below), heal: Math.max(1, Math.floor(heal)) * ripen })
  if (d.hasItem('Sitrus Berry')) return at(0.5, g === 3 ? 30 : hp / 4)
  if (d.hasItem('Oran Berry', 'Berry')) return at(0.5, 10)
  if (d.hasItem('Gold Berry')) return at(0.5, 30)
  if (d.hasItem('Figy Berry', 'Wiki Berry', 'Mago Berry', 'Aguav Berry', 'Iapapa Berry'))
    return at(g < 7 || d.hasAbility('Gluttony') ? 0.5 : 0.25, hp / (g < 7 ? 8 : g === 7 ? 2 : 3))
  return null
}

/** Chance de cada HP; [0] = berry ainda guardada, [1] = já usada. */
type Spread = [Map<number, number>, Map<number, number>]
const put = (m: Map<number, number>, hp: number, p: number) => m.set(hp, (m.get(hp) ?? 0) + p)

export function knockOuts({ result, generation, rolls, endures, maxUses, itemGone }: KnockOutInput): { chances: number[]; after: string[] } {
  const { defender: d } = result
  const max = d.maxHP()
  const { change, after } = endOfTurn(result, generation, itemGone)
  const berry = healingBerry(result, generation, itemGone)
  let state: Spread = [new Map([[d.curHP(), 1]]), new Map()]
  let down = 0
  const chances: number[] = []

  const strike = (hit: Rolls, first: boolean) => {
    const next: Spread = [new Map(), new Map()]
    state.forEach((side, used) => {
      for (const [hp, p] of side)
        for (const damage of hit) {
          let left = hp - damage
          const each = p / hit.length
          if (left <= 0 && first && endures && hp === max) left = 1
          if (left <= 0) down += each
          else if (berry && !used && left <= berry.below) put(next[1], Math.min(max, left + berry.heal), each)
          else put(next[used], left, each)
        }
    })
    state = next
  }

  for (let k = 1; k <= maxUses; k++) {
    const hits = rolls(k)
    if (generation === 1 && hits.length > 1) strike(hits[0].map((v) => v * hits.length), k === 1) // um sorteio só para todos
    else hits.forEach((hit, i) => strike(hit, k === 1 && i === 0))
    const delta = change(k)
    if (delta !== 0) {
      const next: Spread = [new Map(), new Map()]
      state.forEach((side, used) => {
        for (const [hp, p] of side) {
          const left = Math.min(max, hp + delta)
          if (left <= 0) down += p
          else if (berry && !used && left <= berry.below) put(next[1], Math.min(max, left + berry.heal), p)
          else put(next[used], left, p)
        }
      })
      state = next
    }
    const alive = state[0].size + state[1].size > 0
    chances.push(alive ? Math.min(down, 1) : 1)
    if (!alive) break
  }
  if (berry) after.push('berry')
  return { chances, after }
}
