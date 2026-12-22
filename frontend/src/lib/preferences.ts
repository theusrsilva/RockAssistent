import { useSyncExternalStore } from 'react'
import { api } from './api'
import type { Battle } from './competitive/battle'
import type { Draft } from './competitive/build'

// Preferências da interface (D45). Quem guarda é o servidor, por conta (GET/PUT /api/settings/preferences): a janela do PC
// abre numa porta diferente a cada vez e perde o localStorage. O localStorage é só uma cópia, para a tela já nascer certa
// (tema e idioma na entrada pela rede) e para funcionar se o servidor não responder.

export interface PreferenceValues {
  theme: 'system' | 'light' | 'dark'
  language: 'pt-BR' | 'en'
  /** Último jogo escolhido na Pokédex. */
  'dex.game': string
  /** A lista da Pokédex estava em "Todos os jogos". */
  'dex.allGames': boolean
  'dex.countVault': boolean
  /** O último adversário e as condições da calculadora de dano (readBattle confere). */
  'dex.calc': Battle
  'vgc.myTeam': string
  /** Fixados: a barra do PC e a bolinha do celular têm cada uma a sua posição. */
  'pins.dock': { right: number; bottom: number }
  'pins.bubble': { right: number; bottom: number }
  [key: `hunt.step.${string}`]: number
  /** Rascunho da aba Competitivo, por Pokémon (readDraft confere). */
  [key: `dex.draft.${number}`]: Draft
  [key: `guides.starter.${string}`]: string
  [key: `nuzlocke.expanded.${string}`]: string[]
}
export type PreferenceKey = keyof PreferenceValues & string

interface Saved {
  value: unknown
  updatedAt: string
}

const CACHE = 'traderock.'
const OWNER_KEY = 'traderock.prefs.owner'

// Nomes que o localStorage já usava antes de as preferências irem para o servidor.
const cacheNames: Record<string, string> = { 'dex.allGames': 'dex.allGames', 'dex.countVault': 'dex.countVault', 'vgc.myTeam': 'vgc.myteam' }
const plain = new Set(['theme', 'language', 'dex.game', 'dex.allGames', 'dex.countVault', 'dex.calc', 'vgc.myTeam', 'pins.dock', 'pins.bubble'])
const perItem = ['dex.draft.', 'hunt.step.', 'guides.starter.', 'nuzlocke.expanded.']

const cacheName = (key: string) => CACHE + (cacheNames[key] ?? key)
const isText = (key: string) => ['theme', 'language', 'dex.game', 'vgc.myTeam'].includes(key) || key.startsWith('guides.starter.')
const isFlag = (key: string) => key === 'dex.allGames' || key === 'dex.countVault'

function encode(key: string, value: unknown): string {
  if (isText(key)) return String(value)
  if (isFlag(key)) return value ? '1' : '0'
  return JSON.stringify(value)
}

function decode(key: string, text: string): unknown {
  if (isText(key)) return text || null
  if (isFlag(key)) return text !== '0'
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function readCache(key: string): unknown {
  try {
    const text = localStorage.getItem(cacheName(key))
    return text === null ? null : decode(key, text)
  } catch {
    return null // sem armazenamento (janela privada)
  }
}

function writeCache(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(cacheName(key))
    else localStorage.setItem(cacheName(key), encode(key, value))
  } catch {
    // idem
  }
}

/** Preferências que estão no localStorage agora. */
function cachedKeys(): string[] {
  try {
    const names = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    const items = names
      .filter((n) => n.startsWith(CACHE))
      .map((n) => n.slice(CACHE.length))
      .filter((k) => perItem.some((p) => k.startsWith(p) && k.length > p.length))
    return [...[...plain].filter((k) => names.includes(cacheName(k))), ...items]
  } catch {
    return []
  }
}

const memory = new Map<string, unknown>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function subscribePreferences(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** O valor de agora (null = nada escolhido). O mesmo objeto enquanto não mudar. */
export function getPreference<K extends PreferenceKey>(key: K): PreferenceValues[K] | null {
  if (!memory.has(key)) memory.set(key, readCache(key))
  return memory.get(key) as PreferenceValues[K] | null
}

export function usePreference<K extends PreferenceKey>(key: K): PreferenceValues[K] | null {
  return useSyncExternalStore(subscribePreferences, () => getPreference(key), () => null)
}

// Um envio por vez, com tudo o que mudou enquanto o anterior ia: a última escolha é sempre a que fica.
let pending = new Map<string, unknown>()
// O que o servidor não gravou: escolher de novo o mesmo valor tenta outra vez.
const unsaved = new Set<string>()
let sending: Promise<boolean> | null = null
// Muda ao entrar ou sair da conta: o que ficou para enviar da anterior não vai para a próxima.
let session = 0

async function send(): Promise<boolean> {
  const mine = session
  let ok = true
  while (pending.size > 0 && mine === session) {
    const batch = pending
    pending = new Map()
    try {
      await api.put('/api/settings/preferences', Object.fromEntries(batch))
      for (const key of batch.keys()) unsaved.delete(key)
    } catch {
      for (const key of batch.keys()) unsaved.add(key)
      ok = false
    }
  }
  return ok
}

function flush(): Promise<boolean> {
  sending ??= send().finally(() => {
    sending = null
  })
  return sending
}

/** Muda na hora na tela e grava no servidor. Devolve false se ele não gravou (vale só nesta visita). */
export function setPreference<K extends PreferenceKey>(key: K, value: PreferenceValues[K] | null): Promise<boolean> {
  if (!unsaved.has(key) && JSON.stringify(getPreference(key)) === JSON.stringify(value)) return sending ?? Promise.resolve(true)
  memory.set(key, value)
  writeCache(key, value)
  pending.set(key, value)
  notify()
  return flush()
}

/**
 * Busca as preferências da conta, antes de a tela aparecer. O servidor vence; o que só existe neste navegador (guardado
 * antes de a preferência ir para o servidor) sobe para ele, mas nunca o que é de outra conta.
 */
export async function loadPreferences(owner: string): Promise<void> {
  const mine = ++session
  let saved: Record<string, Saved>
  try {
    saved = await api.get<Record<string, Saved>>('/api/settings/preferences')
  } catch {
    return // sem resposta: segue com a cópia local
  }
  if (mine !== session) return
  unsaved.clear()
  let cacheOwner: string | null = null
  try {
    cacheOwner = localStorage.getItem(OWNER_KEY)
    localStorage.setItem(OWNER_KEY, owner)
  } catch {
    // sem armazenamento
  }
  const mineOnly = cacheOwner === null || cacheOwner === owner
  pending = new Map()
  for (const key of cachedKeys()) {
    if (key in saved) continue
    const value = readCache(key)
    // O idioma padrão era gravado sozinho ao abrir: não é uma escolha.
    if (mineOnly && value !== null && !(key === 'language' && value === 'pt-BR')) pending.set(key, value)
    else writeCache(key, null)
  }
  memory.clear()
  for (const [key, { value }] of Object.entries(saved)) {
    memory.set(key, value)
    writeCache(key, value)
  }
  // Uma chave por vez: um valor antigo que o servidor não aceita não segura os outros.
  const uploads = [...pending]
  pending = new Map()
  notify()
  for (const [key, value] of uploads) void api.put('/api/settings/preferences', { [key]: value }).catch(() => undefined)
}

/** Saiu da conta: some tudo deste navegador, menos o tema e o idioma da tela de entrada. */
export function resetPreferences() {
  session++
  unsaved.clear()
  pending = new Map()
  for (const key of cachedKeys()) if (key !== 'theme' && key !== 'language') writeCache(key, null)
  memory.clear()
  notify()
}
