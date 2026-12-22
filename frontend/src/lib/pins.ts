import { useEffect, useSyncExternalStore } from 'react'
import { api } from './api'

/** Pokémon fixado (GET/PUT /api/dex/pins): espécie, forma da ficha (null na padrão), jogo e o nome que aparece. */
export interface DexPin {
  species: number
  formId: number | null
  game: string
  name: string
}

/** Quantos cabem (decisão do autor; o servidor também confere). */
export const MAX_PINS = 12

// Uma lista só para o app inteiro: o botão da ficha e a barra (ou a bolinha) mudam juntos.
let pins: DexPin[] = []
let loaded = false
let loading = false
const listeners = new Set<() => void>()

function set(next: DexPin[]) {
  pins = next
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

async function load() {
  if (loaded || loading) return
  loading = true
  try {
    set(await api.get<DexPin[]>('/api/dex/pins'))
    loaded = true
  } catch {
    // sem lista agora: tenta de novo na próxima tela que usar
  } finally {
    loading = false
  }
}

/** Grava a lista; se o servidor recusar, volta a anterior e devolve false. */
async function save(next: DexPin[]): Promise<boolean> {
  const previous = pins
  set(next)
  try {
    set(await api.put<DexPin[]>('/api/dex/pins', next))
    return true
  } catch {
    set(previous)
    return false
  }
}

export const samePin = (a: { species: number; formId: number | null }, b: { species: number; formId: number | null }) =>
  a.species === b.species && (a.formId ?? null) === (b.formId ?? null)

export function usePins() {
  const list = useSyncExternalStore(subscribe, () => pins)
  useEffect(() => {
    void load()
  }, [])
  return {
    pins: list,
    full: list.length >= MAX_PINS,
    isPinned: (p: { species: number; formId: number | null }) => list.some((x) => samePin(x, p)),
    /** Fixa no fim da lista (ou troca o jogo e o nome, se já estava). */
    pin: (p: DexPin) => {
      const at = list.findIndex((x) => samePin(x, p))
      if (at >= 0) return save(list.map((x, i) => (i === at ? p : x)))
      if (list.length >= MAX_PINS) return Promise.resolve(false)
      return save([...list, p])
    },
    unpin: (p: { species: number; formId: number | null }) => save(list.filter((x) => !samePin(x, p))),
  }
}

/** Saiu da conta: a próxima conta busca a lista dela. */
export function resetPins() {
  loaded = false
  set([])
}

/** Os fixados mudaram fora daqui (sincronização). */
export async function reloadPins() {
  if (!loaded) return
  loaded = false
  await load()
}
