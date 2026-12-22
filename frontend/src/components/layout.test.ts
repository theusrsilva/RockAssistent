import { describe, expect, it } from 'vitest'
import ptBR from '../locales/pt-BR.json'
import en from '../locales/en.json'
import { mainLinks, menuFor } from './Layout'

function lookup(obj: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)
}

describe('menu principal', () => {
  it('segue a ordem das áreas do RockAssistent', () => {
    expect(mainLinks.map((l) => l.to)).toEqual(['/', '/pokedex', '/itemdex', '/guias', '/boxes', '/trocas', '/mystery-gift', '/nuzlocke', '/hunt', '/historico', '/baixar'])
    expect(menuFor({ pc: true, online: false }).all.map((l) => l.to)).not.toContain('/baixar')
  })

  it('no celular, as abas são Início, Pokédex, Boxes e Trocas; Itemdex e Guias vão para o Mais', () => {
    const menu = menuFor({ pc: true, online: false })
    expect(menu.tabs.map((l) => l.to)).toEqual(['/', '/pokedex', '/boxes', '/trocas'])
    expect(menu.more.map((l) => l.to)).toContain('/guias')
    expect(menu.more.map((l) => l.to)).toContain('/itemdex')
  })

  it('online, some o que depende do PC e as abas são Início, Pokédex, Nuzlocke e Hunt', () => {
    const menu = menuFor({ pc: false, online: true })
    expect(menu.all.map((l) => l.to)).toEqual(['/', '/pokedex', '/itemdex', '/guias', '/nuzlocke', '/hunt', '/historico', '/baixar'])
    expect(menu.tabs.map((l) => l.to)).toEqual(['/', '/pokedex', '/nuzlocke', '/hunt'])
    expect(menu.more.map((l) => l.to)).toEqual(['/itemdex', '/guias', '/historico', '/baixar'])
  })

  it('toda aba do celular tem o nome curto nos dois idiomas', () => {
    for (const l of [menuFor({ pc: true, online: false }), menuFor({ pc: false, online: true })].flatMap((m) => m.tabs)) {
      expect(typeof lookup(ptBR, `ui.mobileNav.${l.icon}`), l.icon).toBe('string')
      expect(typeof lookup(en, `ui.mobileNav.${l.icon}`), l.icon).toBe('string')
    }
  })

  it('o Mystery Gift é só da janela do PC', () => {
    expect(mainLinks.filter((l) => l.localOnly).map((l) => l.to)).toEqual(['/mystery-gift'])
  })

  it('cada item tem texto nos dois idiomas', () => {
    for (const l of mainLinks) {
      expect(typeof lookup(ptBR, l.key), `${l.key} em pt-BR`).toBe('string')
      expect(typeof lookup(en, l.key), `${l.key} em en`).toBe('string')
    }
  })
})
