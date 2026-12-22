import { describe, expect, it } from 'vitest'
import en from '../locales/en.json'
import ptBR from '../locales/pt-BR.json'
import { ApiError } from './api'
import { canSync, cloudErrorKey } from './cloud'
import { isSyncedPath } from './synced'
import type { Me } from './types'

const me = (over: Partial<Me>) => ({ authenticated: true, local: true, id: null, ...over }) as Me

describe('sincronização', () => {
  it('só o dono do PC vê a aba', () => {
    expect(canSync(me({}))).toBe(true)
    expect(canSync(me({ local: false, id: '00000000-0000-0000-0000-000000000001' }))).toBe(true)
    expect(canSync(me({ local: false, id: 'outra' }))).toBe(false)
    expect(canSync(me({ local: false, id: 'x', online: { logoutUrl: 'https://x' } }))).toBe(false)
    expect(canSync(null)).toBe(false)
  })

  it('todo erro tem texto nos dois idiomas', () => {
    expect(cloudErrorKey('offline')).toBe('sync.errors.offline')
    expect(cloudErrorKey(new ApiError(502, 'cloud_denied', []))).toBe('sync.errors.denied')
    expect(cloudErrorKey(new Error('x'))).toBe('sync.errors.failed')
    expect(Object.keys(en.sync.errors)).toEqual(Object.keys(ptBR.sync.errors))
    for (const code of ['offline', 'denied', 'unavailable', 'busy', 'app_outdated', 'online_outdated', 'failed'])
      expect(ptBR.sync.errors).toHaveProperty(code)
  })

  it('só os dados da conta são relidos', () => {
    expect(isSyncedPath('/api/hunts?all=true')).toBe(true)
    expect(isSyncedPath('/api/nuzlocke')).toBe(true)
    expect(isSyncedPath('/api/dex/species/25')).toBe(false)
    expect(isSyncedPath(null)).toBe(false)
  })
})
