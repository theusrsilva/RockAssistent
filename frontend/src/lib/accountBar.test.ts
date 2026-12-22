import { describe, expect, it } from 'vitest'
import en from '../locales/en.json'
import ptBR from '../locales/pt-BR.json'
import { accountBar } from './accountBar'
import type { CloudConflict } from './cloud'
import type { Me } from './types'

const me = (m: Partial<Me>) => ({ authenticated: true, ...m }) as Me
const on = { state: 'on' as const, account: 'Ana', conflicts: [], lastError: null }
const off = { ...on, state: 'off' as const, account: null }

describe('linha da conta no menu', () => {
  it('na versão online: o nome, atualizar e sair', () => {
    expect(accountBar(me({ local: false, username: 'Ana', online: { logoutUrl: 'https://x' } }), null)).toEqual({ name: 'Ana', sync: 'refresh', logout: true })
  })

  it('na janela do PC: a conta conectada e sincronizar, sem sair', () => {
    expect(accountBar(me({}), on)).toEqual({ name: 'Ana', sync: 'now', logout: false })
    expect(accountBar(me({}), { ...on, lastError: 'offline' })?.sync).toBe('retry')
    expect(accountBar(me({}), { ...on, lastError: 'offline', conflicts: [{} as CloudConflict] })?.sync).toBe('choose')
  })

  it('no PC sem conta, convida a conectar; sem o estado, não mostra nada', () => {
    for (const state of ['off', 'pairing', 'preview'] as const) expect(accountBar(me({}), { ...off, state })).toEqual({ name: null, sync: null, logout: false })
    expect(accountBar(me({}), null)).toBeNull()
  })

  it('no modo servidor: sair sempre, sincronizar só para o dono do PC', () => {
    const owner = me({ local: false, username: 'dono', id: '00000000-0000-0000-0000-000000000001' })
    expect(accountBar(owner, on)).toEqual({ name: 'dono', sync: 'now', logout: true })
    expect(accountBar(owner, off)).toEqual({ name: 'dono', sync: null, logout: true })
    expect(accountBar(me({ local: false, username: 'bia', id: 'outra' }), on)).toEqual({ name: 'bia', sync: null, logout: true })
  })

  it('tem os textos nos dois idiomas', () => {
    for (const l of [ptBR, en]) for (const k of ['now', 'retry', 'choose', 'refresh', 'connect', 'refreshed', 'refreshFailed']) expect(l.account).toHaveProperty(k)
  })
})
