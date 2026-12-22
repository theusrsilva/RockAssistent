import { canSync, type CloudStatus } from './cloud'
import type { Me } from './types'

export interface AccountBarState {
  /** null = ainda sem conta: o lugar do nome leva a conectar. */
  name: string | null
  /** now: sincronizar; retry: a última falhou; choose: falta escolher uma run; refresh: online, só busca o que o PC já mandou. */
  sync: 'now' | 'retry' | 'choose' | 'refresh' | null
  logout: boolean
}

/** O que a linha da conta mostra; null = nada (o estado da sincronização ainda não chegou). */
export function accountBar(me: Me | null, cloud: Pick<CloudStatus, 'state' | 'account' | 'conflicts' | 'lastError'> | null): AccountBarState | null {
  if (me?.online) return { name: me.username ?? '', sync: 'refresh', logout: true }
  const on = canSync(me) && cloud?.state === 'on'
  const sync = !on ? null : cloud.conflicts.length > 0 ? 'choose' : cloud.lastError ? 'retry' : 'now'
  // Pelo celular (modo servidor) há login de verdade; na janela do PC, não.
  if (me?.local === false) return { name: me.username ?? '', sync, logout: true }
  if (!me || !cloud) return null
  return { name: on ? (cloud.account ?? '?') : null, sync, logout: false }
}
