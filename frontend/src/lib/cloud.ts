import { useEffect, useSyncExternalStore } from 'react'
import { ApiError, api } from './api'
import { useAuth } from './auth'
import { reloadPins } from './pins'
import { loadPreferences } from './preferences'
import { appliedChanged } from './synced'
import type { Me } from './types'

// Sincronização com a versão online (D47), no app do PC. Quem faz tudo é o servidor local, em segundo plano; aqui só se
// mostra o estado e se avisa as telas quando chega algo de fora.

export interface CloudRunSide {
  name: string
  status: string
  caught: number
  dead: number
  events: number
  lastEventAt: string | null
}
export interface CloudConflict {
  id: string
  name: string
  game: string
  pc: CloudRunSide
  online: CloudRunSide
}
export interface CloudStatus {
  state: 'off' | 'pairing' | 'preview' | 'on'
  url: string
  account: string | null
  userCode: string | null
  pairUrl: string | null
  expiresAt: string | null
  interval: number | null
  syncing: boolean
  lastSyncAt: string | null
  lastError: string | null
  changes: number
  skipped: number
  conflicts: CloudConflict[]
}
export interface SyncCounts {
  marks: number
  pins: number
  prefs: number
  hunts: number
  runs: number
  builds: number
}
export interface CloudPreview {
  account: string | null
  pc: SyncCounts
  online: SyncCounts
}

const LOCAL_OWNER = '00000000-0000-0000-0000-000000000001'
const POLL_MS = 15_000

/** Só o dono do PC sincroniza: a janela local ou, pelo celular, a conta dele. */
export const canSync = (me: Me | null) => !!me && !me.online && (me.local !== false || me.id === LOCAL_OWNER)

let status: CloudStatus | null = null
const listeners = new Set<() => void>()

/** Guarda o estado novo e, se entrou algo de fora, faz as telas relerem. */
export function setCloudStatus(next: CloudStatus, owner: string) {
  const changed = status !== null && next.changes !== status.changes
  status = next
  listeners.forEach((l) => l())
  if (!changed) return
  void loadPreferences(owner)
  void reloadPins()
  appliedChanged()
}

export function useCloudStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

/** O dono das preferências, como o AuthProvider chama. */
export const ownerOf = (me: Me | null) => me?.id ?? 'local'

/** Uma vez no app: acompanha o estado de tempos em tempos (pedido local, não vai à internet). */
export function useCloudWatcher() {
  const { me } = useAuth()
  const on = canSync(me)
  const online = !!me?.online
  const owner = ownerOf(me)
  useEffect(() => {
    if (!on) return
    const read = () => {
      if (document.visibilityState === 'hidden') return
      api.get<CloudStatus>('/api/cloud').then((s) => setCloudStatus(s, owner)).catch(() => undefined)
    }
    read()
    const timer = setInterval(read, POLL_MS)
    return () => clearInterval(timer)
  }, [on, owner])
  // Versão online: ao voltar para a página, relê o que o PC pode ter mandado enquanto ela estava escondida.
  useEffect(() => {
    if (!online) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') appliedChanged()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [online])
}

/** Versão online: relê o que o PC já mandou. Falha se o servidor não responder. */
export async function refreshOnline(owner: string) {
  await api.get('/api/dex/pins')
  await Promise.all([loadPreferences(owner), reloadPins()])
  appliedChanged()
}

const known = new Set(['offline', 'denied', 'unavailable', 'busy', 'app_outdated', 'online_outdated'])

/** Chave do texto de um erro da sincronização (do estado ou de um pedido). */
export function cloudErrorKey(error: unknown): string {
  const code = typeof error === 'string' ? error : error instanceof ApiError ? (error.code ?? '').replace(/^cloud_/, '') : ''
  return `sync.errors.${known.has(code) ? code : 'failed'}`
}
