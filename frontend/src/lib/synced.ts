import { useSyncExternalStore } from 'react'

// Sobe quando dados da conta mudaram fora desta tela (sincronização, D47): quem mostra esses dados busca de novo.
let version = 0
const listeners = new Set<() => void>()

export function appliedChanged() {
  version++
  listeners.forEach((l) => l())
}

export function useAppliedChanges() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
  )
}

const synced = ['/api/hunts', '/api/nuzlocke', '/api/history', '/api/dex/collection']

export const isSyncedPath = (path: string | null) => !!path && synced.some((p) => path === p || path.startsWith(`${p}?`) || path.startsWith(`${p}/`))
